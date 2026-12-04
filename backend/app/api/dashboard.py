"""Dashboard endpoints."""
from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.database.db import get_db
from app.models import ChaosTest, Workflow, WorkflowExecution
from app.schemas import DashboardStats, ExecutionSummary
from app.services.serializers import execution_summary
from app.services.simulator import Simulator

router = APIRouter(prefix="/api/dashboard", tags=["dashboard"])


@router.get("/stats", response_model=DashboardStats)
def stats(db: Session = Depends(get_db)):
    live = WorkflowExecution.is_chaos.is_(False)
    raids = db.scalar(select(func.coalesce(func.sum(WorkflowExecution.raids_completed), 0)).where(live))
    failed = db.scalar(select(func.coalesce(func.sum(WorkflowExecution.raids_failed), 0)).where(live))
    recoveries = db.scalar(select(func.coalesce(func.sum(WorkflowExecution.recovery_count), 0)))
    from app.api.executions import active_live_execution
    active = active_live_execution(db)
    sim = Simulator("main").peek()
    return {
        "total_workflows": db.scalar(select(func.count(Workflow.id))),
        "total_executions": db.scalar(select(func.count(WorkflowExecution.id)).where(live)),
        "total_raids": raids,
        "successful_raids": raids - failed,
        "failed_raids": failed,
        "recovery_count": recoveries,
        "chaos_tests_passed": db.scalar(select(func.count(ChaosTest.id)).where(ChaosTest.passed.is_(True),
                                                                              ChaosTest.mode == "replay")),
        "chaos_tests_total": db.scalar(select(func.count(ChaosTest.id)).where(ChaosTest.mode == "replay")),
        "active_execution": execution_summary(active) if active else None,
        "simulator": sim,
        "system": {"backend": "ONLINE", "database": "SQLite (WAL, synchronous=FULL)",
                   "simulator_network": "CONNECTED" if sim["network_up"] else "DISCONNECTED",
                   "max_raids": settings.max_raids, "max_recovery_attempts": settings.max_recovery_attempts,
                   "mode": "SIMULATOR PROTOTYPE - no real game is automated"},
    }


@router.get("/analytics")
def analytics(db: Session = Depends(get_db)):
    from app.services import analytics as an
    return an.build(db)


@router.get("/audit")
def audit_log(limit: int = Query(200, ge=1, le=1000), actor: str | None = None, db: Session = Depends(get_db)):
    """Audit trail: operator actions and automatic safety actions, newest first."""
    from app.models import AuditLog
    q = select(AuditLog).order_by(AuditLog.id.desc()).limit(limit)
    if actor:
        q = q.where(AuditLog.actor == actor)
    return [{"id": a.id, "actor": a.actor, "action": a.action, "target": a.target, "outcome": a.outcome,
             "detail": a.detail, "created_at": a.created_at.isoformat() + "Z"} for a in db.scalars(q).all()]


@router.get("/checkpoints/{execution_id}")
def checkpoints(execution_id: str, db: Session = Depends(get_db)):
    from app.models import Checkpoint
    rows = db.scalars(select(Checkpoint).where(Checkpoint.execution_id == execution_id).order_by(Checkpoint.id)).all()
    return [{"id": c.id, "raid": c.raid_number, "step_seq": c.step_seq, "raids_completed": c.raids_completed,
             "data": c.data, "created_at": c.created_at.isoformat() + "Z"} for c in rows]


@router.get("/adapters")
def adapters():
    from app.adapters import adapters_info
    return adapters_info()


@router.get("/recent-executions", response_model=list[ExecutionSummary])
def recent(limit: int = Query(8, ge=1, le=50), db: Session = Depends(get_db)):
    rows = db.scalars(select(WorkflowExecution).where(WorkflowExecution.is_chaos.is_(False))
                      .order_by(WorkflowExecution.started_at.desc()).limit(limit)).all()
    return [execution_summary(e) for e in rows]
