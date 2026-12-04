"""Real Game Companion + Settings endpoints."""
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database.db import get_db
from app.models import CompanionEvent, CompanionSession, utcnow
from app.services import companion, settings_store

router = APIRouter(tags=["companion", "settings"])


class SessionCreate(BaseModel):
    game: str = Field(default="Clash of Clans", min_length=1, max_length=80)
    raids_planned: int = Field(default=5, ge=1, le=50)
    battle_minutes: int = Field(default=3, ge=1, le=30)


class EventCreate(BaseModel):
    kind: str
    data: dict[str, Any] = Field(default_factory=dict)


class Trouble(BaseModel):
    what: str = Field(pattern="^(disconnected|app_closed|unsure)$")


def _get(db: Session, sid: str) -> CompanionSession:
    s = db.get(CompanionSession, sid)
    if s is None:
        raise HTTPException(404, "Companion session not found")
    return s


@router.get("/api/companion/sessions")
def list_sessions(db: Session = Depends(get_db)):
    rows = db.scalars(select(CompanionSession).order_by(CompanionSession.created_at.desc()).limit(20)).all()
    return [companion.serialize(s, companion.events(db, s.id)) for s in rows]


@router.post("/api/companion/sessions", status_code=201)
def create_session(body: SessionCreate, db: Session = Depends(get_db)):
    s = CompanionSession(game=body.game, raids_planned=body.raids_planned, battle_minutes=body.battle_minutes)
    db.add(s)
    db.commit()
    return companion.serialize(s, [])


@router.get("/api/companion/sessions/{sid}")
def read_session(sid: str, db: Session = Depends(get_db)):
    s = _get(db, sid)
    return companion.serialize(s, companion.events(db, sid))


@router.post("/api/companion/sessions/{sid}/events")
def add_event(sid: str, body: EventCreate, db: Session = Depends(get_db)):
    s = _get(db, sid)
    if s.status != "ACTIVE":
        raise HTTPException(409, "This session has ended")
    data = companion.validate(body.kind, body.data)
    db.add(CompanionEvent(session_id=sid, kind=body.kind, data_json=CompanionEvent.dumps(data)))
    db.commit()
    return companion.serialize(s, companion.events(db, sid))


@router.post("/api/companion/sessions/{sid}/trouble")
def trouble(sid: str, body: Trouble, db: Session = Depends(get_db)):
    """Something went wrong in the real game: log it and get a safe recommendation."""
    s = _get(db, sid)
    db.add(CompanionEvent(session_id=sid, kind=body.what, data_json="{}"))
    db.commit()
    evs = companion.events(db, sid)
    return {"advice": companion.advise(s, evs, body.what), "session": companion.serialize(s, evs)}


@router.post("/api/companion/sessions/{sid}/end")
def end_session(sid: str, db: Session = Depends(get_db)):
    s = _get(db, sid)
    s.status, s.ended_at = "ENDED", utcnow()
    db.commit()
    return companion.serialize(s, companion.events(db, sid))


@router.get("/api/settings")
def get_settings(db: Session = Depends(get_db)):
    return settings_store.current(db)


@router.put("/api/settings")
def put_settings(changes: dict[str, Any], db: Session = Depends(get_db)):
    return settings_store.update(db, changes)
