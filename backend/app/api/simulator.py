"""Mock simulator endpoints (state + manual testing triggers)."""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database.db import get_db
from app.schemas import ActionResult, SimulatorAction, SimulatorReset
from app.services.simulator import Simulator
from app.websocket.manager import manager

router = APIRouter(prefix="/api/simulator", tags=["simulator"])


@router.get("/state")
def state():
    return Simulator("main").peek()


@router.post("/action", response_model=ActionResult)
async def action(body: SimulatorAction, db: Session = Depends(get_db)):
    snap = Simulator("main").apply_manual_event(body.event)
    from app.api.executions import active_live_execution
    ex = active_live_execution(db)
    if ex:
        await manager.broadcast(ex.id)
    return ActionResult(message=f"Simulator event '{body.event}' applied", data=snap)


@router.post("/reset", response_model=ActionResult)
def reset(body: SimulatorReset | None = None, db: Session = Depends(get_db)):
    from app.api.executions import active_live_execution
    if active_live_execution(db) is not None:
        raise HTTPException(409, "Cannot reset the simulator while an execution is active")
    snap = Simulator("main").reset(body.seed if body else None)
    return ActionResult(message="Simulator reset", data=snap)
