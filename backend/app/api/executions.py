"""Execution endpoints: start / pause / resume / stop / journal / emergency stop."""
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.enums import ACTIVE_EXECUTION_STATUSES, ExecutionStatus
from app.database.db import get_db
from app.models import ExecutionStep, RecoveryEvent, WorkflowExecution
from app.schemas import ActionResult, ExecutionStart, ExecutionSummary
from app.services import execution_engine as engine
from app.services import safety_manager
from app.services.runner import runner
from app.services.serializers import execution_detail, execution_summary, recovery_out, step_out
from app.services.simulator import Simulator
from app.websocket.manager import manager

router = APIRouter(prefix="/api/executions", tags=["executions"])


def _get(db: Session, execution_id: str) -> WorkflowExecution:
    ex = db.get(WorkflowExecution, execution_id)
    if ex is None:
        raise HTTPException(404, "Execution not found")
    return ex


def active_live_execution(db: Session) -> WorkflowExecution | None:
    return db.scalar(select(WorkflowExecution).where(
        WorkflowExecution.is_chaos.is_(False),
        WorkflowExecution.status.in_(ACTIVE_EXECUTION_STATUSES),
    ).order_by(WorkflowExecution.started_at.desc()))


@router.get("", response_model=list[ExecutionSummary])
def list_executions(include_chaos: bool = False, limit: int = Query(100, ge=1, le=500),
                    db: Session = Depends(get_db)):
    q = select(WorkflowExecution).order_by(WorkflowExecution.started_at.desc()).limit(limit)
    if not include_chaos:
        q = q.where(WorkflowExecution.is_chaos.is_(False))
    return [execution_summary(e) for e in db.scalars(q).all()]


@router.get("/active")
def active(db: Session = Depends(get_db)):
    ex = active_live_execution(db)
    if ex is None:
        latest = db.scalar(select(WorkflowExecution).where(WorkflowExecution.is_chaos.is_(False))
                           .order_by(WorkflowExecution.started_at.desc()))
        return {"active": None, "latest": execution_detail(db, latest) if latest else None}
    return {"active": execution_detail(db, ex), "latest": None}


@router.post("/start", response_model=ActionResult)
async def start(body: ExecutionStart, db: Session = Depends(get_db)):
    current = active_live_execution(db)
    if current is not None:
        raise HTTPException(409, f"Execution {current.id} is still {current.status}. Stop it first.")
    if body.reset_simulator:
        Simulator("main").reset()
    ex = engine.start_execution(db, body.workflow_id)
    runner.ensure_running(ex.id)
    return ActionResult(message=f"Started {ex.id} pinned to v{ex.version_number}", data=execution_summary(ex))


@router.post("/emergency-stop", response_model=ActionResult)
async def emergency_stop(db: Session = Depends(get_db)):
    stopped = safety_manager.emergency_stop_all(db)
    for ex_id in stopped:
        await manager.broadcast(ex_id)
    return ActionResult(message=f"EMERGENCY STOP: {len(stopped)} execution(s) halted", data={"stopped": stopped})


@router.post("/restart-backend", response_model=ActionResult)
async def restart_backend():
    """Simulate a backend process restart: drop all workers, then startup recovery."""
    resumed = await runner.simulate_restart()
    return ActionResult(message=f"Backend restarted. Reconciled and resumed: {resumed or 'none'}",
                        data={"resumed": resumed})


@router.get("/{execution_id}")
def read(execution_id: str, db: Session = Depends(get_db)):
    return execution_detail(db, _get(db, execution_id))


class DecideBody(BaseModel):
    choice: str = Field(pattern="^(confirm_done|confirm_not_done|cancel|rollback)$")


@router.post("/{execution_id}/rollback")
async def rollback(execution_id: str, db: Session = Depends(get_db)):
    """Saga: undo the supported completed actions of the current raid."""
    from app.services import operator
    ex = _get(db, execution_id)
    result = operator.rollback(db, ex)
    await manager.broadcast(ex.id)
    return result


@router.post("/{execution_id}/decide")
async def decide(execution_id: str, body: DecideBody, db: Session = Depends(get_db)):
    """Human-in-the-loop answer when RaidOS could not verify an action by itself."""
    from app.services import operator
    ex = _get(db, execution_id)
    result = operator.decide(db, ex, body.choice)
    db.refresh(ex)
    if ex.status == ExecutionStatus.RUNNING.value:
        runner.ensure_running(ex.id)
    await manager.broadcast(ex.id)
    return result


@router.get("/{execution_id}/params")
def get_params(execution_id: str, db: Session = Depends(get_db)):
    from app.services import operator
    return operator.params_of(_get(db, execution_id))


@router.patch("/{execution_id}/params")
async def patch_params(execution_id: str, changes: dict[str, Any], db: Session = Depends(get_db)):
    """Live workflow modification for THIS run (the pinned version is not edited)."""
    from app.services import operator
    ex = _get(db, execution_id)
    result = operator.modify(db, ex, changes)
    await manager.broadcast(ex.id)
    return result


@router.get("/{execution_id}/report")
def report(execution_id: str, db: Session = Depends(get_db)):
    from app.services import reports
    return reports.build(db, _get(db, execution_id))


@router.get("/{execution_id}/journal")
def read_journal(execution_id: str, db: Session = Depends(get_db)):
    ex = _get(db, execution_id)
    steps = db.scalars(select(ExecutionStep).where(ExecutionStep.execution_id == ex.id)
                       .order_by(ExecutionStep.seq)).all()
    events = db.scalars(select(RecoveryEvent).where(RecoveryEvent.execution_id == ex.id)
                        .order_by(RecoveryEvent.id)).all()
    return {"execution": execution_summary(ex), "steps": [step_out(s) for s in steps],
            "recovery_events": [recovery_out(e) for e in events]}


@router.post("/{execution_id}/pause", response_model=ActionResult)
async def pause(execution_id: str, db: Session = Depends(get_db)):
    ex = _get(db, execution_id)
    engine.pause(db, ex)
    await manager.broadcast(ex.id)
    return ActionResult(message=f"Execution is {ex.status}")


@router.post("/{execution_id}/resume", response_model=ActionResult)
async def resume(execution_id: str, db: Session = Depends(get_db)):
    ex = _get(db, execution_id)
    result = engine.resume(db, ex)
    db.refresh(ex)
    if ex.status in (ExecutionStatus.RUNNING.value, ExecutionStatus.WAITING_RECONNECT.value):
        runner.ensure_running(ex.id)
    await manager.broadcast(ex.id)
    return ActionResult(ok=ex.status == ExecutionStatus.RUNNING.value, message=f"Execution is {ex.status}",
                        decision=result.get("decision"), reason=result.get("reason"))


@router.post("/{execution_id}/confirm", response_model=ActionResult)
async def confirm(execution_id: str, db: Session = Depends(get_db)):
    """Manual confirmation for a sensitive simulated operation (e.g. gem spending)."""
    ex = _get(db, execution_id)
    result = engine.confirm_pending(db, ex)
    db.refresh(ex)
    if ex.status == ExecutionStatus.RUNNING.value:
        runner.ensure_running(ex.id)
    await manager.broadcast(ex.id)
    return ActionResult(message=f"Execution is {ex.status}", decision=result.get("decision"),
                        reason=result.get("reason"))


@router.post("/{execution_id}/stop", response_model=ActionResult)
async def stop(execution_id: str, db: Session = Depends(get_db)):
    ex = _get(db, execution_id)
    engine.stop(db, ex)
    await manager.broadcast(ex.id)
    return ActionResult(message=f"Execution is {ex.status}")
