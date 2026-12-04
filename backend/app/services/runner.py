"""
Live Runner - drives executions in the background with asyncio.

The runner holds NO important state. It only calls `run_step()` in a loop;
everything it does is persisted by the engine. Killing the runner (or the
whole process) loses nothing: on restart, `startup_recovery()` reconciles the
journal and the runner simply continues.
"""
from __future__ import annotations

import asyncio
import logging

from app.core.config import settings
from app.core.enums import ExecutionStatus
from app.database import db as database
from app.models import WorkflowExecution
from app.services import execution_engine as engine
from app.services import journal
from app.websocket.manager import manager

log = logging.getLogger("raidos.runner")
TERMINAL = {ExecutionStatus.COMPLETED.value, ExecutionStatus.STOPPED.value, ExecutionStatus.FAILED.value}


class Runner:
    def __init__(self) -> None:
        self.tasks: dict[str, asyncio.Task] = {}
        self.restarting = False

    def ensure_running(self, execution_id: str) -> None:
        task = self.tasks.get(execution_id)
        if task is None or task.done():
            self.tasks[execution_id] = asyncio.create_task(self._loop(execution_id))

    async def _loop(self, execution_id: str) -> None:
        delay = settings.step_delay_ms / 1000
        while True:
            crashed = None
            with database.session_scope() as db:
                try:
                    engine.run_step(db, execution_id)
                except engine.SimulatedCrash as crash:
                    crashed = crash
                except Exception as err:  # unexpected bug: stop safely, never loop blindly
                    log.exception("step failed")
                    db.rollback()
                    ex = db.get(WorkflowExecution, execution_id)
                    ex.status = ExecutionStatus.PAUSED.value
                    ex.pause_reason = f"Internal error: {err}"
                    journal.log(db, execution_id, f"Internal error, paused safely: {err}", "error")
                    db.commit()
                ex = db.get(WorkflowExecution, execution_id)
                status = ex.status if ex else ExecutionStatus.FAILED.value

            if crashed is not None:
                await self._on_crash(execution_id, str(crashed))
                return
            await manager.broadcast(execution_id)
            if status in TERMINAL or status == ExecutionStatus.PAUSED.value:
                return
            await asyncio.sleep(delay)

    async def _on_crash(self, execution_id: str, message: str) -> None:
        with database.session_scope() as db:
            journal.log(db, execution_id, f"💥 SIMULATED BACKEND CRASH: {message}", "error")
            db.commit()
        await manager.broadcast(execution_id)
        await asyncio.sleep(1.5)
        await self.simulate_restart()

    async def simulate_restart(self) -> list[str]:
        """Throw away all in-memory workers, then run the real startup recovery."""
        self.restarting = True
        current = asyncio.current_task()
        for task in list(self.tasks.values()):
            if task is not current and not task.done():
                task.cancel()
        self.tasks.clear()
        with database.session_scope() as db:
            resumed = engine.startup_recovery(db)
            from sqlalchemy import select
            ids = db.scalars(select(WorkflowExecution.id).where(
                WorkflowExecution.status == ExecutionStatus.WAITING_RECONNECT.value)).all()
        for ex_id in list(resumed) + list(ids):
            self.ensure_running(ex_id)
            await manager.broadcast(ex_id)
        self.restarting = False
        return resumed

    def stop_all(self) -> None:
        for task in self.tasks.values():
            task.cancel()
        self.tasks.clear()


runner = Runner()


async def autopilot_loop(period_s: float = 3.0) -> None:
    """Background loop: start scheduled sessions when they are due."""
    from app.services import autopilot
    while True:
        try:
            with database.session_scope() as db:
                started = autopilot.run_due(db)
            for ex_id in started:
                with database.session_scope() as db:
                    journal.log(db, ex_id, "🤖 Started automatically by Autopilot", "success")
                    db.commit()
                runner.ensure_running(ex_id)
                await manager.broadcast(ex_id)
        except asyncio.CancelledError:
            raise
        except Exception:  # never let the scheduler die
            log.exception("autopilot tick failed")
        await asyncio.sleep(period_s)
