"""
Failsafe - what RaidOS does when RaidOS ITSELF fails.

Recovery from game failures lives in the reconciliation engine. This module
protects the automation engine's own parts:

  component        failure                      alternative move
  ---------------  ---------------------------  ------------------------------------------
  Database         cannot write (locked, disk)  SAFE MODE: "no journal, no action" - stop
                                                issuing game actions, probe the database
                                                with back-off, reconcile when it is back
  Worker           frozen or died               WATCHDOG: detects a stale heartbeat or a
                                                dead task, restarts the worker; the worker
                                                always reconciles before acting
  Journal file     damaged / lost               BACKUPS every few minutes (SQLite backup
                                                API) + integrity check on startup
  Game link        unreachable                  Session Continuity Manager (existing)
  Live updates     WebSocket drops              frontend falls back to polling
  Whole backend    process dies                 startup recovery reconciles everything

The in-memory state below is for REPORTING only. Every decision that matters
is still taken from the SQLite journal, so losing this state loses nothing.
"""
from __future__ import annotations

import sqlite3
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy import text

from app.core.config import settings
from app.database import db as database

MAX_BACKUPS = 10
BACKUP_EVERY_S = 300
STALE_HEARTBEAT_S = 8.0


class DatabaseUnavailable(Exception):
    """The journal cannot be written - no action may be taken."""


@dataclass
class FailsafeState:
    # demo fault switches (Failsafe Center "break it" buttons)
    fault_db_down: bool = False
    fault_freeze_worker: bool = False
    # safe mode
    safe_mode: bool = False
    safe_mode_since: float | None = None
    safe_mode_reason: str = ""
    db_probe_failures: int = 0
    next_db_probe_at: float = 0.0
    safe_mode_episodes: int = 0
    # watchdog
    heartbeats: dict[str, float] = field(default_factory=dict)
    watchdog_restarts: int = 0
    last_watchdog_action: str = ""
    # backups
    last_backup_at: float | None = None
    last_backup_file: str | None = None
    last_integrity: str = "not checked"
    events: list[dict] = field(default_factory=list)

    def note(self, component: str, message: str, level: str = "info") -> None:
        self.events.append({"ts": datetime.now(timezone.utc).isoformat(), "component": component,
                            "message": message, "level": level})
        self.events = self.events[-40:]


state = FailsafeState()


# ---------------------------------------------------------------- database / safe mode
def db_path() -> Path | None:
    if database.engine is not None and database.engine.url.get_backend_name() == "sqlite":
        return Path(database.engine.url.database) if database.engine.url.database else None
    url = settings.database_url
    return Path(url.replace("sqlite:///", "", 1)) if url.startswith("sqlite:///") else None


def db_writable() -> tuple[bool, str]:
    """Probe: can we open a write transaction on the journal right now?"""
    if state.fault_db_down:
        return False, "database unavailable (demo fault: disk/lock failure)"
    try:
        with database.engine.connect() as conn:
            conn.exec_driver_sql("BEGIN IMMEDIATE")
            conn.exec_driver_sql("ROLLBACK")
        return True, "ok"
    except Exception as err:  # locked, read-only, disk full, file missing...
        return False, f"database unavailable: {err}"


def guard_database() -> None:
    """
    Called before every engine step. Raises DatabaseUnavailable while the
    journal cannot be written ("no journal, no action"), probing with back-off.
    """
    now = time.monotonic()
    if state.safe_mode and now < state.next_db_probe_at:
        raise DatabaseUnavailable(state.safe_mode_reason)
    ok, why = db_writable()
    if ok:
        if state.safe_mode:
            down_for = now - (state.safe_mode_since or now)
            state.note("database", f"Journal writable again after {down_for:.0f}s - leaving SAFE MODE, reconciling before acting", "success")
            state.safe_mode = False
            state.db_probe_failures = 0
            state.safe_mode_since = None
            from app.services import audit
            audit.record("system", "safe_mode_ended", None, down_seconds=round(down_for, 1))
            raise _Recovered(down_for)
        return
    state.db_probe_failures += 1
    backoff = min(2 ** (state.db_probe_failures - 1), 8)
    state.next_db_probe_at = now + backoff
    if not state.safe_mode:
        state.safe_mode = True
        state.safe_mode_since = now
        state.safe_mode_episodes += 1
        state.note("database", f"{why} -> SAFE MODE: no game actions until the journal is writable", "error")
    state.safe_mode_reason = why
    raise DatabaseUnavailable(why)


def enter_safe_mode(why: str) -> None:
    now = time.monotonic()
    state.db_probe_failures += 1
    state.next_db_probe_at = now + min(2 ** (state.db_probe_failures - 1), 8)
    if not state.safe_mode:
        state.safe_mode = True
        state.safe_mode_since = now
        state.safe_mode_episodes += 1
        state.note("database", f"{why} -> SAFE MODE: no game actions until the journal is writable", "error")
    state.safe_mode_reason = why


class _Recovered(Exception):
    """Internal signal: the database just came back (caller reconciles first)."""

    def __init__(self, down_for: float):
        super().__init__(down_for)
        self.down_for = down_for


Recovered = _Recovered


# ---------------------------------------------------------------- watchdog
def heartbeat(execution_id: str) -> None:
    state.heartbeats[execution_id] = time.monotonic()


def forget(execution_id: str) -> None:
    state.heartbeats.pop(execution_id, None)


def find_stalled(active_ids: list[str], task_alive: dict[str, bool], now: float | None = None) -> list[tuple[str, str]]:
    """
    Pure decision for the watchdog. Returns (execution_id, reason) pairs for
    runs that should have a worker but whose worker is dead or frozen.
    """
    now = time.monotonic() if now is None else now
    out = []
    for ex_id in active_ids:
        alive = task_alive.get(ex_id, False)
        beat = state.heartbeats.get(ex_id)
        if not alive:
            out.append((ex_id, "worker is not running"))
        elif beat is not None and now - beat > STALE_HEARTBEAT_S:
            out.append((ex_id, f"no heartbeat for {now - beat:.0f}s (worker frozen)"))
    return out


# ---------------------------------------------------------------- backups & integrity
def backup_dir() -> Path:
    p = db_path()
    base = p.parent if p else Path(".")
    d = base / "backups"
    d.mkdir(parents=True, exist_ok=True)
    return d


def make_backup(reason: str = "scheduled") -> dict:
    """Consistent hot copy of the journal using SQLite's online backup API."""
    src = db_path()
    if src is None or not src.exists():
        return {"ok": False, "detail": "no SQLite journal file to back up"}
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    dst = backup_dir() / f"raidos-{stamp}.db"
    with sqlite3.connect(src) as s, sqlite3.connect(dst) as d:
        s.backup(d)
    backups = sorted(backup_dir().glob("raidos-*.db"))
    for old in backups[:-MAX_BACKUPS]:
        old.unlink(missing_ok=True)
    state.last_backup_at = time.time()
    state.last_backup_file = dst.name
    state.note("backup", f"Journal backup saved ({reason}): {dst.name}", "success")
    return {"ok": True, "file": dst.name, "kept": min(len(backups), MAX_BACKUPS)}


def backup_due() -> bool:
    return state.last_backup_at is None or time.time() - state.last_backup_at > BACKUP_EVERY_S


def integrity_check() -> dict:
    try:
        with database.engine.connect() as conn:
            result = conn.execute(text("PRAGMA integrity_check")).scalar()
    except Exception as err:
        result = f"error: {err}"
    state.last_integrity = str(result)
    ok = result == "ok"
    state.note("journal", f"Integrity check: {result}", "success" if ok else "error")
    return {"ok": ok, "result": result}


def list_backups() -> list[dict]:
    try:
        files = sorted(backup_dir().glob("raidos-*.db"), reverse=True)
    except Exception:
        return []
    return [{"file": f.name, "size_kb": round(f.stat().st_size / 1024, 1),
             "created": datetime.fromtimestamp(f.stat().st_mtime).isoformat()} for f in files]
