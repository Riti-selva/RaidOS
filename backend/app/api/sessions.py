"""Session Continuity endpoints."""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.enums import ExecutionStatus
from app.database.db import get_db
from app.models import RaidSession, RecoveryEvent, WorkflowExecution
from app.schemas import ActionResult, SessionStatusUpdate
from app.services import session_manager
from app.services.runner import runner
from app.services.serializers import execution_summary, recovery_out, session_out
from app.services.simulator import Simulator
from app.websocket.manager import manager

router = APIRouter(prefix="/api/sessions", tags=["sessions"])


def _get(db: Session, session_id: str) -> tuple[RaidSession, WorkflowExecution]:
    s = db.get(RaidSession, session_id)
    if s is None:
        raise HTTPException(404, "Session not found")
    return s, db.get(WorkflowExecution, s.execution_id)


@router.get("")
def list_sessions(db: Session = Depends(get_db)):
    rows = db.execute(
        select(RaidSession, WorkflowExecution)
        .join(WorkflowExecution, WorkflowExecution.id == RaidSession.execution_id)
        .where(WorkflowExecution.is_chaos.is_(False))
        .order_by(WorkflowExecution.started_at.desc()).limit(20)
    ).all()
    return [{"session": session_out(s), "execution": execution_summary(e)} for s, e in rows]


@router.get("/{session_id}")
def read(session_id: str, db: Session = Depends(get_db)):
    s, ex = _get(db, session_id)
    history = db.scalars(select(RecoveryEvent).where(RecoveryEvent.execution_id == ex.id)
                         .order_by(RecoveryEvent.id.desc())).all()
    return {"session": session_out(s), "execution": execution_summary(ex),
            "simulator": Simulator(ex.sim_id).peek(),
            "recovery_history": [recovery_out(e) for e in history]}


@router.post("/{session_id}/disconnect", response_model=ActionResult)
async def disconnect(session_id: str, db: Session = Depends(get_db)):
    s, ex = _get(db, session_id)
    Simulator(ex.sim_id).set_network(False)
    if ex.status in (ExecutionStatus.RUNNING.value, ExecutionStatus.PAUSED.value):
        session_manager.handle_disconnect(db, ex, reason="internet disconnected")
    runner.ensure_running(ex.id)  # keeps probing for reconnection
    await manager.broadcast(ex.id)
    return ActionResult(message="Internet disconnected. RaidOS stopped issuing actions and saved the journal.")


@router.post("/{session_id}/reconnect", response_model=ActionResult)
async def reconnect(session_id: str, db: Session = Depends(get_db)):
    s, ex = _get(db, session_id)
    summary = session_manager.reconnect(db, ex, restore_network=True)
    db.refresh(ex)
    if ex.status == ExecutionStatus.RUNNING.value:
        runner.ensure_running(ex.id)
    await manager.broadcast(ex.id)
    return ActionResult(ok=summary["decision"] != "PAUSE", message=summary["case"],
                        decision=summary["decision"], reason=summary["reason"], data=summary)


@router.post("/{session_id}/set-status", response_model=ActionResult)
async def set_status(session_id: str, body: SessionStatusUpdate, db: Session = Depends(get_db)):
    """Decide what the simulated game server will report (or record a manual verification)."""
    s, ex = _get(db, session_id)
    snap = session_manager.set_server_session_status(ex, body.status)
    await manager.broadcast(ex.id)
    return ActionResult(message=f"Simulator will report session {body.status}",
                        data={"simulator_state": snap["display_state"]})
