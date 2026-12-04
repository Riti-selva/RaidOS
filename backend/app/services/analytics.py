"""
Recovery Score and analytics across all real (non-drill) runs.

  * recovery time      - from a failure event (disconnect, crash, maintenance,
                         outage...) to the next "back to work" decision
  * successful vs manual recoveries
  * duplicates prevented - COMPLETE decisions: the action had already happened,
                           so it was NOT sent again
  * failed / unknown steps, Plan B moves, game-app restarts
  * Recovery Score 0-100 = share of recoveries handled without a person,
    minus a heavy penalty for any action that was really applied twice
"""
from __future__ import annotations

from collections import Counter

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import ExecutionStep, RecoveryEvent, WorkflowExecution
from app.services.simulator import Simulator

FAILURE_TRIGGERS = {"network_disconnect", "game_crash", "game_freeze", "server_maintenance", "database_outage",
                    "backend_restart", "watchdog_restart", "session_unknown", "unexpected_popup"}
BACK_TO_WORK = {"RESUME", "COMPLETE", "RETRY", "REROUTE"}


def build(db: Session) -> dict:
    runs = db.scalars(select(WorkflowExecution).where(WorkflowExecution.is_chaos.is_(False))
                      .order_by(WorkflowExecution.started_at)).all()
    ids = [r.id for r in runs]
    events = db.scalars(select(RecoveryEvent).where(RecoveryEvent.execution_id.in_(ids))
                        .order_by(RecoveryEvent.id)).all() if ids else []
    steps = db.scalars(select(ExecutionStep).where(ExecutionStep.execution_id.in_(ids))).all() if ids else []

    decisions = Counter(e.decision for e in events if e.trigger != "network_disconnect")
    manual = decisions.get("PAUSE", 0)
    automatic = sum(v for k, v in decisions.items() if k != "PAUSE")

    # recovery time: failure event -> next back-to-work decision in the same run
    times = []
    by_run: dict[str, list[RecoveryEvent]] = {}
    for e in events:
        by_run.setdefault(e.execution_id, []).append(e)
    for evs in by_run.values():
        for i, e in enumerate(evs):
            if e.trigger in FAILURE_TRIGGERS:
                nxt = next((x for x in evs[i + 1:] if x.decision in BACK_TO_WORK), None)
                if e.decision in BACK_TO_WORK:
                    times.append(0.0)
                elif nxt is not None:
                    times.append((nxt.created_at - e.created_at).total_seconds())

    counts = Simulator("main").raw().get("key_counts", {})
    duplicates = sum(1 for k, c in counts.items() if c > 1 and any(k.startswith(i) for i in ids))
    failed_steps = sum(1 for s in steps if s.status in ("FAILED", "UNKNOWN"))
    total_recoveries = automatic + manual
    score = 100 if total_recoveries == 0 else round(100 * automatic / total_recoveries)
    score = max(0, score - 25 * duplicates)

    per_run = []
    for r in runs[-12:]:
        evs = by_run.get(r.id, [])
        per_run.append({"id": r.id, "name": r.workflow_name, "status": r.status, "raids": r.raids_completed,
                        "recoveries": sum(1 for e in evs if e.trigger != "network_disconnect"),
                        "manual": sum(1 for e in evs if e.decision == "PAUSE"),
                        "started_at": r.started_at.isoformat() + "Z"})
    return {
        "recovery_score": score,
        "runs": len(runs),
        "recoveries_total": total_recoveries,
        "recoveries_automatic": automatic,
        "recoveries_manual": manual,
        "duplicates_prevented": decisions.get("COMPLETE", 0),
        "duplicate_actions": duplicates,
        "failed_steps": failed_steps,
        "plan_b_moves": decisions.get("REROUTE", 0),
        "game_restarts": decisions.get("RESTART", 0),
        "rollbacks": decisions.get("ROLLBACK", 0),
        "avg_recovery_seconds": round(sum(times) / len(times), 1) if times else 0,
        "max_recovery_seconds": round(max(times), 1) if times else 0,
        "decisions": dict(decisions),
        "per_run": per_run,
    }
