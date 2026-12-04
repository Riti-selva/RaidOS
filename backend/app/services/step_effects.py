"""
What happens when a step becomes VERIFIED.

Marking a step VERIFIED, applying its effects (raid counters, loot, session
info) and moving the workflow cursor to the next node all happen in ONE
database transaction. Either all of it is saved or none of it - so after a
crash the journal and the cursor can never disagree.
"""
from __future__ import annotations

import json

from sqlalchemy.orm import Session

from app.core.enums import ExecutionStatus, SessionStatus, StepStatus
from app.models import ExecutionStep, WorkflowExecution, utcnow
from app.services import journal
from app.services.workflow_engine import evaluate_condition, find_node, next_node_key, node_config


def _checkpoint(db: Session, execution: WorkflowExecution, step: ExecutionStep, snapshot: dict | None) -> None:
    """Persistent checkpoint, written in the same transaction as the verified step."""
    from app.models import Checkpoint
    results = execution.context.get("raid_results", [])
    db.add(Checkpoint(
        execution_id=execution.id, raid_number=execution.current_raid, step_seq=step.seq,
        raids_completed=execution.raids_completed,
        data_json=json.dumps({
            "version": execution.version_number,
            "last_result": execution.context.get("last_result"),
            "loot_total": {k: sum((r.get("loot_gained") or {}).get(k, 0) for r in results) for k in ("gold", "elixir", "dark_elixir")},
            "resources": (snapshot or {}).get("resources"),
            "overrides": execution.context.get("overrides", {}),
        }, default=str),
    ))
    journal.log(db, execution.id, f"💾 Checkpoint saved after raid {execution.current_raid} (step #{step.seq})", "success")


def finalize_verified_step(
    db: Session,
    execution: WorkflowExecution,
    step: ExecutionStep,
    graph: dict,
    snapshot: dict | None,
    evidence: dict | None,
    explanation: str,
    commit: bool = True,
) -> str | None:
    now = utcnow()
    step.status = StepStatus.VERIFIED.value
    step.verified_at = now
    step.completed_at = step.completed_at or now
    step.updated_at = now
    step.evidence_json = json.dumps({
        "simulator_event": evidence,
        "observation": journal.compact_observation(snapshot),
        "verification": explanation,
    }, default=str)

    node = find_node(graph, step.node_key)
    if node:
        from app.services.execution_engine import effective_config
        config = effective_config(execution, node)
    else:
        config = {}
    session = journal.get_session(db, execution.id)
    handle = None
    t = step.node_type

    # ---- node specific effects ------------------------------------------
    if t == "search_match":
        execution.search_count += 1
    elif t == "check_loot":
        execution.set_context(loot=(snapshot or {}).get("loot"))
    elif t == "condition":
        ok, text = evaluate_condition(config, execution.context, execution.search_count)
        handle = "true" if ok else "false"
        step.evidence_json = json.dumps({"verification": text, "branch": handle})
        journal.log(db, execution.id, f"Condition: {text} -> branch '{handle}'")
    elif t == "execute_deployment":
        battle_id = ((evidence or {}).get("result") or {}).get("battle_id")
        execution.set_context(battle_id=battle_id)
        if session:
            session.raid_id = battle_id
            session.session_status = SessionStatus.ACTIVE.value
    elif t == "record_result":
        result = (snapshot or {}).get("battle_result") or {}
        execution.raids_completed += 1
        if not result.get("victory", True):
            execution.raids_failed += 1
        history = execution.context.get("raid_results", [])
        history.append({"raid": execution.current_raid, **result})
        execution.set_context(raid_results=history, last_result=result)
        if session:
            session.session_status = SessionStatus.ENDED.value
        journal.log(db, execution.id,
                    f"Raid {execution.current_raid} result: {result.get('stars')}★ "
                    f"{result.get('destruction')}% destruction", "success")
    elif t == "return_home":
        if session:
            session.session_status = SessionStatus.NONE.value
    elif t == "repeat":
        _checkpoint(db, execution, step, snapshot)   # raid finished and verified -> save point
        if execution.current_raid < execution.total_raids:
            execution.current_raid += 1
            execution.search_count = 0
            handle = "loop"
            journal.log(db, execution.id, f"Starting raid {execution.current_raid}/{execution.total_raids}")
        else:
            handle = "done"

    # ---- move the cursor -------------------------------------------------
    if t == "end":
        nxt = None
    elif handle:
        nxt = next_node_key(graph, step.node_key, handle)
    else:
        nxt = next_node_key(graph, step.node_key)

    execution.current_node_key = nxt
    execution.updated_at = now
    if nxt is None:
        execution.status = ExecutionStatus.COMPLETED.value
        execution.ended_at = now
        journal.log(db, execution.id, "Workflow completed", "success")

    if session and snapshot:
        session.last_confirmed_state = snapshot.get("state", session.last_confirmed_state)
        session.last_observation_at = now

    journal.log(db, execution.id, f"✔ {step.node_key} VERIFIED ({explanation})", "success")
    if commit:
        db.commit()
    return nxt
