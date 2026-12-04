"""
Safety Manager - limits and manual confirmations.

* Raid limit: a workflow can never run more than RAIDOS_MAX_RAIDS raids.
* Search limit: stop searching forever for a good base.
* Spending gems (even simulated ones) needs an explicit human confirmation.
* Gold spending is capped by RAIDOS_MAX_RESOURCE_SPEND.
* Emergency stop halts every running execution immediately.
"""
from __future__ import annotations

from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.enums import ACTIVE_EXECUTION_STATUSES, ExecutionStatus
from app.models import WorkflowExecution, utcnow


@dataclass
class SafetyResult:
    allowed: bool
    reason: str = ""
    needs_confirmation: bool = False


def check_step(execution: WorkflowExecution, node_type: str, config: dict, step_key: str) -> SafetyResult:
    if node_type == "search_match" and execution.search_count >= settings.max_searches_per_raid:
        return SafetyResult(False, f"Search limit reached ({settings.max_searches_per_raid} searches in one raid)")

    if node_type == "manage_resources":
        gems = int(config.get("spend_gems", 0) or 0)
        approved = execution.context.get("approved_confirmations", [])
        if gems > 0 and step_key not in approved:
            return SafetyResult(
                False,
                f"Manual confirmation required: spend {gems} SIMULATED gems on '{config.get('upgrade', 'upgrade')}'",
                needs_confirmation=True,
            )
    return SafetyResult(True)


def clamp_params(node_type: str, config: dict) -> dict:
    """Parameters sent to the simulator, clamped to safe limits."""
    params = dict(config)
    if node_type == "manage_resources":
        params["spend_gold"] = max(0, min(int(config.get("spend_gold", 0) or 0), settings.max_resource_spend))
    return params


def emergency_stop_all(db: Session) -> list[str]:
    """Stop every non-finished execution. Returns their ids."""
    stopped = []
    rows = db.scalars(
        select(WorkflowExecution).where(WorkflowExecution.status.in_(ACTIVE_EXECUTION_STATUSES))
    ).all()
    for ex in rows:
        ex.status = ExecutionStatus.STOPPED.value
        ex.pause_reason = "EMERGENCY STOP"
        ex.ended_at = utcnow()
        stopped.append(ex.id)
    db.commit()
    return stopped
