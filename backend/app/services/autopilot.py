"""
Autopilot - runs workflows by itself on a schedule.

Each schedule says WHAT to run (a workflow), WHEN (once at a time, or every N
minutes) and HOW MANY sessions. A background loop calls `run_due()` every few
seconds; it starts the next due session only when no other run is active, so
two runs never fight over the same simulated village.

Everything is stored in SQLite, so schedules survive backend restarts.
"""
from __future__ import annotations

from datetime import datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.enums import ACTIVE_EXECUTION_STATUSES, SimState
from app.models import Schedule, Workflow, WorkflowExecution, utcnow
from app.services import execution_engine as engine
from app.services.simulator import Simulator

SAFE_START_STATES = {SimState.HOME.value, SimState.ARMY_READY.value}


def create(db: Session, name: str, workflow_id: int, mode: str, interval_minutes: int,
           sessions_total: int, start_at: datetime | None) -> Schedule:
    if db.get(Workflow, workflow_id) is None:
        raise ValueError("Workflow not found")
    if mode not in ("once", "every"):
        raise ValueError("mode must be 'once' or 'every'")
    sch = Schedule(
        name=name, workflow_id=workflow_id, mode=mode,
        interval_minutes=max(1, interval_minutes), sessions_total=1 if mode == "once" else max(1, sessions_total),
        next_run_at=start_at or utcnow(),
    )
    db.add(sch)
    db.commit()
    return sch


def active_run(db: Session) -> WorkflowExecution | None:
    return db.scalar(select(WorkflowExecution).where(
        WorkflowExecution.is_chaos.is_(False), WorkflowExecution.status.in_(ACTIVE_EXECUTION_STATUSES)))


def run_due(db: Session, now: datetime | None = None) -> list[str]:
    """Start the next due session (at most one). Returns started execution ids."""
    now = now or utcnow()
    due = db.scalars(select(Schedule).where(
        Schedule.enabled.is_(True), Schedule.next_run_at.is_not(None), Schedule.next_run_at <= now,
    ).order_by(Schedule.next_run_at)).all()
    if not due:
        return []
    busy = active_run(db)
    if busy is not None:
        for sch in due:
            sch.last_note = f"Waiting: run {busy.id} is still {busy.status.lower()}"
        db.commit()
        return []

    sch = due[0]
    sim = Simulator("main")
    snap = sim.peek()
    if snap["state"] not in SAFE_START_STATES or not snap["network_up"] or snap["session_status"] == "UNKNOWN":
        sim.reset()  # never start a session on top of an unfinished battle
    ex = engine.start_execution(db, sch.workflow_id)
    sch.sessions_done += 1
    sch.last_run_at = now
    sch.last_execution_id = ex.id
    sch.last_note = f"Started session {sch.sessions_done}/{sch.sessions_total}"
    if sch.mode == "once" or sch.sessions_done >= sch.sessions_total:
        sch.next_run_at = None
        sch.enabled = False
    else:
        sch.next_run_at = now + timedelta(minutes=sch.interval_minutes)
    db.commit()
    return [ex.id]


def run_now(db: Session, sch: Schedule) -> None:
    sch.enabled = True
    sch.next_run_at = utcnow() - timedelta(seconds=1)
    db.commit()
