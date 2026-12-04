"""
Run report: everything a judge (or player) wants to know about one execution,
including the "automation value": how much RaidOS handled without a person.
"""
from __future__ import annotations

from collections import Counter

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import ExecutionStep, RecoveryEvent, WorkflowExecution
from app.services.simulator import Simulator

MANUAL_MINUTES_PER_RAID = 4      # rough time a player spends on one raid by hand


def build(db: Session, ex: WorkflowExecution) -> dict:
    steps = db.scalars(select(ExecutionStep).where(ExecutionStep.execution_id == ex.id)).all()
    events = db.scalars(select(RecoveryEvent).where(RecoveryEvent.execution_id == ex.id)
                        .order_by(RecoveryEvent.id)).all()
    results = ex.context.get("raid_results", [])
    decisions = Counter(e.decision for e in events if e.trigger != "network_disconnect")
    human = sum(1 for e in events if e.trigger in ("manual_resume",)) + (1 if ex.manual_verification_required else 0)
    automatic = sum(1 for e in events if e.decision != "PAUSE" and e.trigger != "network_disconnect")

    # duplicate check: did the simulator ever apply one of this run's keys twice?
    counts = Simulator(ex.sim_id).raw().get("key_counts", {})
    dups = [k for k, c in counts.items() if k.startswith(ex.id) and c > 1]

    loot = {k: sum((r.get("loot_gained") or {}).get(k, 0) for r in results) for k in ("gold", "elixir", "dark_elixir")}
    duration = ((ex.ended_at or ex.updated_at) - ex.started_at).total_seconds() if ex.started_at else 0
    return {
        "execution_id": ex.id,
        "workflow_name": ex.workflow_name,
        "version_number": ex.version_number,
        "status": ex.status,
        "raids": results,
        "raids_completed": ex.raids_completed,
        "total_raids": ex.total_raids,
        "victories": sum(1 for r in results if r.get("victory")),
        "stars": sum(r.get("stars", 0) for r in results),
        "avg_destruction": round(sum(r.get("destruction", 0) for r in results) / len(results)) if results else 0,
        "loot": loot,
        "steps_total": len(steps),
        "steps_verified": sum(1 for s in steps if s.status == "VERIFIED"),
        "decisions": dict(decisions),
        "recoveries_automatic": automatic,
        "human_interventions": human,
        "duplicate_actions": len(dups),
        "duration_seconds": round(duration),
        "manual_minutes_saved": ex.raids_completed * MANUAL_MINUTES_PER_RAID,
        "events": [{"decision": e.decision, "scope": e.scope, "trigger": e.trigger, "reason": e.reason,
                    "created_at": e.created_at.isoformat() + "Z"} for e in events],
    }
