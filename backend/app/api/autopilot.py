"""Autopilot endpoints: schedule workflows to run by themselves."""
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database.db import get_db
from app.models import Schedule, Workflow
from app.services import autopilot
from app.services.serializers import iso

router = APIRouter(prefix="/api/autopilot", tags=["autopilot"])


class ScheduleCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    workflow_id: int
    mode: str = Field(pattern="^(once|every)$")
    interval_minutes: int = Field(default=30, ge=1, le=24 * 60)
    sessions_total: int = Field(default=3, ge=1, le=20)
    start_at: datetime | None = None   # None = as soon as possible


def out(s: Schedule, db: Session) -> dict:
    wf = db.get(Workflow, s.workflow_id)
    return {
        "id": s.id, "name": s.name, "workflow_id": s.workflow_id, "workflow_name": wf.name if wf else "?",
        "mode": s.mode, "interval_minutes": s.interval_minutes, "sessions_total": s.sessions_total,
        "sessions_done": s.sessions_done, "enabled": s.enabled, "next_run_at": iso(s.next_run_at),
        "last_run_at": iso(s.last_run_at), "last_execution_id": s.last_execution_id, "last_note": s.last_note,
        "created_at": iso(s.created_at),
    }


def _get(db: Session, schedule_id: int) -> Schedule:
    s = db.get(Schedule, schedule_id)
    if s is None:
        raise HTTPException(404, "Schedule not found")
    return s


@router.get("/schedules")
def list_schedules(db: Session = Depends(get_db)):
    return [out(s, db) for s in db.scalars(select(Schedule).order_by(Schedule.id.desc())).all()]


@router.post("/schedules", status_code=201)
def create_schedule(body: ScheduleCreate, db: Session = Depends(get_db)):
    start = body.start_at
    if start is not None and start.tzinfo is not None:
        start = start.astimezone(timezone.utc).replace(tzinfo=None)
    s = autopilot.create(db, body.name, body.workflow_id, body.mode, body.interval_minutes, body.sessions_total, start)
    return out(s, db)


@router.post("/schedules/{schedule_id}/toggle")
def toggle(schedule_id: int, db: Session = Depends(get_db)):
    s = _get(db, schedule_id)
    s.enabled = not s.enabled
    if s.enabled and s.next_run_at is None and s.sessions_done < s.sessions_total:
        autopilot.run_now(db, s)
    db.commit()
    return out(s, db)


@router.post("/schedules/{schedule_id}/run-now")
def run_now(schedule_id: int, db: Session = Depends(get_db)):
    s = _get(db, schedule_id)
    if s.sessions_done >= s.sessions_total:
        s.sessions_total += 1  # allow one more session
    autopilot.run_now(db, s)
    return out(s, db)


@router.delete("/schedules/{schedule_id}", status_code=204)
def delete(schedule_id: int, db: Session = Depends(get_db)):
    db.delete(_get(db, schedule_id))
    db.commit()
