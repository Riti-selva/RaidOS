"""System health + failsafe controls (Failsafe Center)."""
import time

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.enums import ExecutionStatus
from app.database.db import get_db
from app.models import Schedule, WorkflowExecution
from app.services import failsafe
from app.services.runner import runner
from app.services.simulator import Simulator
from app.websocket.manager import manager

router = APIRouter(prefix="/api/system", tags=["system"])


class FaultRequest(BaseModel):
    fault: str  # db_outage | db_restore | freeze_worker | kill_worker | clear


def _active(db: Session) -> list[WorkflowExecution]:
    return db.scalars(select(WorkflowExecution).where(
        WorkflowExecution.is_chaos.is_(False),
        WorkflowExecution.status.in_([ExecutionStatus.RUNNING.value, ExecutionStatus.WAITING_RECONNECT.value]))).all()


@router.get("/health")
def health(db: Session = Depends(get_db)):
    s = failsafe.state
    writable, why = failsafe.db_writable()
    active = _active(db)
    alive = sum(1 for e in active if runner.alive(e.id))
    sim = Simulator("main").peek()
    remote = bool(settings.game_server_url)
    backups = failsafe.list_backups()
    age = None if s.last_backup_at is None else round(time.time() - s.last_backup_at)
    ws_clients = sum(len(v) for v in manager.connections.values())
    schedules = db.scalar(select(func.count(Schedule.id)).where(Schedule.enabled.is_(True)))

    def comp(key, name, emoji, status, detail, fallback, metrics=None):
        return {"key": key, "name": name, "emoji": emoji, "status": status, "detail": detail,
                "fallback": fallback, "metrics": metrics or {}}

    components = [
        comp("api", "API server", "🖥️", "ok", "FastAPI is answering requests.",
             "If the whole backend dies, nothing is lost: on restart, startup recovery reconciles every unfinished run before acting."),
        comp("database", "Journal database", "🗄️",
             "down" if s.safe_mode or not writable else "ok",
             "SQLite WAL, synchronous=FULL. " + ("Writable." if writable else why),
             "SAFE MODE - 'no journal, no action': stop all game actions, probe with back-off (1-8 s), reconcile when it is back.",
             {"safe_mode": s.safe_mode, "episodes": s.safe_mode_episodes, "integrity": s.last_integrity}),
        comp("worker", "Execution workers", "⚙️",
             "ok" if alive == len(active) else "degraded",
             f"{alive}/{len(active)} active runs have a live worker.",
             "WATCHDOG + LEASES: a dead or frozen worker (no heartbeat for 8 s) is replaced automatically and the run is reconciled first. Each worker holds a lease with a fencing token; a replaced worker that wakes up is fenced out and can never act again.",
             {"restarts": s.watchdog_restarts, "last": s.last_watchdog_action or "—"}),
        comp("backup", "Journal backups", "💾",
             "ok" if backups else "degraded",
             f"{len(backups)} backups kept" + (f", last {age}s ago" if age is not None else ""),
             "Automatic hot backup every 5 minutes and at startup (SQLite backup API) + integrity check, so a damaged journal file can be restored.",
             {"last_file": s.last_backup_file or "—"}),
        comp("game", "Game link", "🎮" if not remote else "🌐",
             "ok" if sim.get("network_up") else "down",
             (f"Real network game server at {settings.game_server_url}: " if remote else "In-process simulator: ")
             + ("connected." if sim.get("network_up") else "unreachable."),
             "SESSION CONTINUITY: stop actions, save the journal, wait, then check the real battle state (resume / record / pause).",
             {"mode": "real network" if remote else "in-process"}),
        comp("game_app", "Game app", "📱",
             "ok" if sim.get("app", "RUNNING") == "RUNNING" else "down",
             f"The game app is {str(sim.get('app', 'RUNNING')).lower()}; {sim.get('app_restarts', 0)} controlled restart(s) so far.",
             "GAME CRASH RECOVERY: detect a crash or freeze, restart the app (limited tries), then verify the real game state before continuing. If it won't come back, pause and ask you.",
             {"app": sim.get("app", "RUNNING"), "restarts": sim.get("app_restarts", 0)}),
        comp("live", "Live updates", "📡", "ok",
             f"{ws_clients} browser connection(s) on the WebSocket.",
             "If the WebSocket drops, the app falls back to polling every few seconds. If this dashboard itself crashes, the backend keeps running; reopening it restores the live view from the saved journal.",
             {"clients": ws_clients}),
        comp("autopilot", "Autopilot scheduler", "🤖", "ok", f"{schedules} active schedule(s).",
             "Never starts a session while another run is active, or on top of an unfinished battle.",
             {"active_schedules": schedules}),
    ]
    overall = "down" if any(c["status"] == "down" for c in components) else \
        "degraded" if any(c["status"] == "degraded" for c in components) else "ok"
    return {"overall": overall, "components": components, "events": list(reversed(s.events)),
            "faults": {"db_down": s.fault_db_down}, "backups": backups[:5]}


@router.post("/fault")
def fault(body: FaultRequest, db: Session = Depends(get_db)):
    s = failsafe.state
    if body.fault == "db_outage":
        s.fault_db_down = True
        s.note("demo", "Database outage injected", "warn")
        return {"message": "Journal database is now 'unavailable'. Watch RaidOS enter SAFE MODE and stop acting."}
    if body.fault in ("db_restore", "clear"):
        s.fault_db_down = False
        s.next_db_probe_at = 0
        return {"message": "Database restored. RaidOS leaves safe mode on its next probe and reconciles."}
    if body.fault in ("freeze_worker", "kill_worker"):
        active = _active(db)
        if not active:
            raise HTTPException(409, "Start a run first: there is no active worker to break.")
        if body.fault == "freeze_worker":
            s.fault_freeze_worker = True
            return {"message": "The worker will freeze. The watchdog should replace it within ~10 s."}
        runner.kill_worker(active[0].id)
        return {"message": "The worker was killed. The watchdog should restart it within a few seconds."}
    raise HTTPException(400, "unknown fault")


@router.post("/backup")
def backup():
    return failsafe.make_backup("manual")


@router.post("/integrity")
def integrity():
    return failsafe.integrity_check()
