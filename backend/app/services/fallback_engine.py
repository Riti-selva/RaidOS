"""
Fallback Engine - the "Plan B" for a step that failed SAFELY.

Pausing is always safe, but a workflow that stops at every hiccup is not much of
an automation. So each node can declare what to do when it fails:

    on_failure = "pause"     -> stop and ask a person (default)
    on_failure = "fallback"  -> follow the node's Plan B branch (edge with
                                sourceHandle "fallback" in the workflow graph)
    on_failure = "skip"      -> continue with the normal next node
                                (only sensible for non-critical steps)

THE SAFETY RULE: this engine is only called when the failure is PROVEN not to
have changed the game:
  * the precondition failed before anything was sent, or
  * a safety limit blocked the step before anything was sent, or
  * the simulator rejected the action synchronously (nothing applied).
Uncertain failures (timeouts, disconnects, conflicts) never come here - they go
through reconciliation, which verifies or pauses. That way a Plan B can never
cause a duplicate or contradictory action.

A reroute limit per raid stops the workflow from bouncing between Plan B paths
forever.
"""
from __future__ import annotations

import json

from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.enums import Decision, ExecutionStatus, RecoveryScope, StepStatus
from app.models import ExecutionStep, WorkflowExecution, utcnow
from app.services import journal
from app.services.workflow_engine import find_node, next_node_key, node_config

POLICIES = ("pause", "fallback", "skip")
MAX_REROUTES_PER_RAID = 5


def plan_b_target(graph: dict, node: dict) -> tuple[str, str | None]:
    """Return (policy, target node key) for a node, without changing anything."""
    policy = node_config(node).get("on_failure", "pause")
    if policy == "fallback":
        return policy, next_node_key(graph, node["id"], "fallback")
    if policy == "skip":
        return policy, next_node_key(graph, node["id"])
    return "pause", None


def handle_safe_failure(db: Session, execution: WorkflowExecution, step: ExecutionStep | None,
                        node: dict, graph: dict, reason: str, pause) -> str:
    """
    Decide the alternative move for a step that provably did not change the game.
    `pause` is the engine's pause function (used when no Plan B applies).
    """
    policy, target = plan_b_target(graph, node)
    if policy == "pause" or target is None:
        return pause(db, execution, step, reason)

    # Reroute limit: avoid endless Plan B loops within one raid.
    counts = execution.context.get("reroutes", {})
    used = counts.get(str(execution.current_raid), 0)
    if used >= settings.max_reroutes_per_raid:
        return pause(db, execution, step,
                     f"{reason} - Plan B already used {used} times in raid {execution.current_raid}, asking a person")
    counts[str(execution.current_raid)] = used + 1

    target_node = find_node(graph, target) or {}
    target_label = (target_node.get("data") or {}).get("label", target)
    move = "Plan B" if policy == "fallback" else "Skipped (non-critical)"

    # The failed step is closed as FAILED and marked as rerouted, so crash
    # recovery knows nothing is pending for it and will never resend it.
    if step is not None:
        step.status = StepStatus.FAILED.value
        step.error = reason
        step.evidence_json = json.dumps({"rerouted_to": target, "policy": policy, "verification": reason})
        step.updated_at = utcnow()

    if target_node and (target_node.get("data") or {}).get("nodeType") == "search_match":
        execution.search_count = 0  # a fresh search round for the new base

    execution.set_context(reroutes=counts)
    execution.current_node_key = target
    execution.status = ExecutionStatus.RUNNING.value
    execution.pause_reason = None
    journal.add_recovery_event(
        db, execution,
        scope=RecoveryScope.WORKFLOW.value,
        trigger=f"{node.get('id')}_failed",
        decision=Decision.REROUTE.value,
        reason=f"{move}: {reason}. Nothing was applied, so it is safe to continue with '{target_label}'.",
        journal_state={"step": journal.step_summary(step), "raid": execution.current_raid},
        observed_state={"policy": policy, "rerouted_to": target, "reroutes_this_raid": used + 1},
    )
    journal.log(db, execution.id, f"↪ {move} → {target_label} ({reason})", "warn")
    db.commit()
    return "rerouted"


def is_rerouted(step: ExecutionStep | None) -> bool:
    return bool(step is not None and step.status == StepStatus.FAILED.value
                and (step.evidence or {}).get("rerouted_to"))
