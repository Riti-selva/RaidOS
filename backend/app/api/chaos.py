"""Chaos Replay Lab endpoints."""
from pydantic import BaseModel, Field
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.enums import ACTIVE_EXECUTION_STATUSES, ChaosType
from app.database.db import get_db
from app.models import ChaosTest, WorkflowExecution
from app.schemas import ChaosInject, ChaosReplay
from app.services import chaos_engine
from app.services.runner import runner
from app.services.serializers import iso
from app.websocket.manager import manager

router = APIRouter(prefix="/api/chaos", tags=["chaos"])


def chaos_out(t: ChaosTest) -> dict:
    return {"id": t.id, "chaos_type": t.chaos_type, "mode": t.mode, "execution_id": t.execution_id,
            "passed": t.passed, "report": t.report, "created_at": iso(t.created_at)}


@router.get("/scenarios")
def scenarios():
    return [{"chaos_type": c.value, "description": chaos_engine.DESCRIPTIONS.get(c, "")} for c in ChaosType]


@router.post("/inject")
async def inject(body: ChaosInject, db: Session = Depends(get_db)):
    """With execution_id: inject into the live run. Without: run a deterministic replay."""
    if body.execution_id is None:
        return chaos_out(chaos_engine.replay(db, body.chaos_type.value))
    ex = db.get(WorkflowExecution, body.execution_id)
    if ex is None:
        raise HTTPException(404, "Execution not found")
    if ex.status not in ACTIVE_EXECUTION_STATUSES:
        raise HTTPException(409, f"Execution is {ex.status}; start a workflow first")
    result = chaos_engine.inject_live(db, body.chaos_type.value, ex)
    runner.ensure_running(ex.id)
    await manager.broadcast(ex.id)
    return result


@router.post("/replay")
def replay(body: ChaosReplay, db: Session = Depends(get_db)):
    return chaos_out(chaos_engine.replay(db, body.chaos_type.value))


class ChaosCustom(BaseModel):
    chaos_type: ChaosType
    raids: int = Field(default=3, ge=1, le=10)
    at_raid: int = Field(default=2, ge=1, le=10)
    seed: int = Field(default=7, ge=0, le=1_000_000)
    intensity: int | None = Field(default=None, ge=0, le=30)
    restart_failures: int = Field(default=0, ge=0, le=10)


@router.post("/custom")
def custom(body: ChaosCustom, db: Session = Depends(get_db)):
    """Configurable chaos experiment: choose the failure, when it strikes and how hard."""
    return chaos_out(chaos_engine.replay(db, body.chaos_type.value, raids=body.raids, at_raid=body.at_raid,
                                         seed=body.seed, intensity=body.intensity, restart_failures=body.restart_failures))


@router.post("/replay-all")
def replay_all(db: Session = Depends(get_db)):
    tests = [chaos_engine.replay(db, c.value) for c in ChaosType]
    return {"passed": sum(t.passed for t in tests), "total": len(tests),
            "results": [chaos_out(t) for t in tests]}


@router.get("/history")
def history(limit: int = Query(50, ge=1, le=500), db: Session = Depends(get_db)):
    rows = db.scalars(select(ChaosTest).order_by(ChaosTest.id.desc()).limit(limit)).all()
    return [chaos_out(t) for t in rows]
