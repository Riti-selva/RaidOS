"""
Execution journal helpers: reading the latest step, writing logs and
recovery events. Callers decide when to commit, so several journal writes can
share ONE transaction (all-or-nothing).
"""
from __future__ import annotations

import json

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (ExecutionLog, ExecutionStep, RaidSession, RecoveryEvent,
                        WorkflowExecution, WorkflowVersion, utcnow)


def latest_step(db: Session, execution_id: str) -> ExecutionStep | None:
    return db.scalar(
        select(ExecutionStep)
        .where(ExecutionStep.execution_id == execution_id)
        .order_by(ExecutionStep.seq.desc())
        .limit(1)
    )


def get_session(db: Session, execution_id: str) -> RaidSession | None:
    return db.scalar(select(RaidSession).where(RaidSession.execution_id == execution_id))


def get_graph(db: Session, execution: WorkflowExecution) -> dict:
    """The PINNED version graph - never the workflow's latest version."""
    version = db.get(WorkflowVersion, execution.version_id)
    return version.graph


def log(db: Session, execution_id: str, message: str, level: str = "info") -> None:
    db.add(ExecutionLog(execution_id=execution_id, message=message, level=level))


def step_summary(step: ExecutionStep | None) -> dict | None:
    if step is None:
        return None
    return {
        "step_id": step.id, "seq": step.seq, "raid": step.raid_number, "node": step.node_key,
        "node_type": step.node_type, "action": step.action, "status": step.status,
        "idempotency_key": step.idempotency_key, "attempts": step.attempts,
    }


def add_recovery_event(
    db: Session,
    execution: WorkflowExecution,
    *,
    scope: str,
    trigger: str,
    decision: str,
    reason: str,
    journal_state: dict | None = None,
    observed_state: dict | None = None,
    action_repeated: bool = False,
) -> RecoveryEvent:
    session = get_session(db, execution.id)
    event = RecoveryEvent(
        execution_id=execution.id,
        session_id=session.id if session else None,
        scope=scope,
        trigger=trigger,
        decision=decision,
        reason=reason,
        journal_state_json=json.dumps(journal_state, default=str) if journal_state is not None else None,
        observed_state_json=json.dumps(observed_state, default=str) if observed_state is not None else None,
        action_repeated=action_repeated,
    )
    db.add(event)
    execution.recovery_count += 1
    execution.updated_at = utcnow()
    if session:
        session.recovery_decision = decision
    log(db, execution.id, f"[{scope}] {trigger} -> {decision}: {reason}",
        "warn" if decision in ("PAUSE", "VERIFY", "RETRY") else "success")
    return event


def compact_observation(snapshot: dict | None) -> dict | None:
    """Trim a simulator snapshot for storing inside recovery events."""
    if snapshot is None:
        return None
    keys = ("display_state", "state", "session_status", "battle_id", "battle_progress",
            "army_ready", "network_up", "response_pending", "popup")
    out = {k: snapshot.get(k) for k in keys}
    out["loot_total"] = (snapshot.get("loot") or {}).get("total")
    return out
