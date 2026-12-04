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
from sqlalchemy.exc import OperationalError

from app.core.enums import RecoveryScope
from app.services import execution_engine as engine
from app.services import failsafe, journal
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
        import uuid
        worker_id = f"worker-{uuid.uuid4().hex[:6]}"
        with database.session_scope() as db:
            fence = engine.acquire_lease(db, execution_id, worker_id)
            journal.log(db, execution_id, f"🔐 {worker_id} took the lease (fencing token {fence})")
            db.commit()
        while True:
            delay = settings.step_delay_ms / 1000
            failsafe.heartbeat(execution_id)
            if failsafe.state.fault_freeze_worker:
                # Demo fault: this worker hangs forever. The watchdog notices the
                # stale heartbeat and replaces it.
                failsafe.state.fault_freeze_worker = False
                failsafe.state.note("worker", f"Worker for {execution_id} froze (demo fault)", "error")
                await asyncio.sleep(3600)

            # "No journal, no action": never touch the game while the journal can't be written.
            try:
                failsafe.guard_database()
            except failsafe.DatabaseUnavailable:
                await asyncio.sleep(1)
                continue
            except failsafe.Recovered as back:
                self._after_db_outage(execution_id, back.down_for)

            crashed = None
            with database.session_scope() as db:
                try:
                    engine.renew_lease(db, execution_id, fence)
                    engine.run_step(db, execution_id, fence=fence)
                except engine.FencedOut as out:
                    # A newer worker owns this run now: step aside without touching the game.
                    failsafe.state.note("worker", f"{worker_id} fenced out ({out}); it stopped safely", "warn")
                    from app.services import audit
                    audit.record("system", "worker_fenced_out", execution_id, worker=worker_id, reason=str(out))
                    return
                except engine.SimulatedCrash as crash:
                    crashed = crash
                except OperationalError as err:  # the journal failed mid-step: safe mode, not pause
                    db.rollback()
                    failsafe.enter_safe_mode(f"journal write failed: {err.orig}")
                    await asyncio.sleep(1)
                    continue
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

    @staticmethod
    def _after_db_outage(execution_id: str, down_for: float) -> None:
        """Database is back: record it and reconcile BEFORE the next action."""
        from app.services.reconciliation_engine import reconcile
        with database.session_scope() as db:
            ex = db.get(WorkflowExecution, execution_id)
            if ex is None:
                return
            journal.add_recovery_event(
                db, ex, scope=RecoveryScope.WORKFLOW.value, trigger="database_outage", decision="WAIT",
                reason=(f"The journal database was unavailable for {down_for:.0f}s. RaidOS issued no game actions "
                        "(no journal, no action), probed with back-off, and now reconciles before continuing."),
                journal_state={"execution_status": ex.status}, observed_state={"safe_mode": True},
            )
            db.commit()
            if ex.status == ExecutionStatus.RUNNING.value:
                reconcile(db, ex, trigger="database_recovered")

    def alive(self, execution_id: str) -> bool:
        task = self.tasks.get(execution_id)
        return task is not None and not task.done()

    def kill_worker(self, execution_id: str) -> bool:
        """Demo fault: the worker dies silently. The watchdog will notice."""
        task = self.tasks.get(execution_id)
        if task is None or task.done():
            return False
        task.cancel()
        failsafe.state.note("worker", f"Worker for {execution_id} was killed (demo fault)", "error")
        return True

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


async def watchdog_loop(period_s: float = 3.0) -> None:
    """
    Watchdog: every few seconds, make sure each active run has a live, moving
    worker. A dead or frozen worker is replaced; the run is reconciled first.
    Also takes the periodic journal backup.
    """
    from sqlalchemy import select
    from app.services.reconciliation_engine import reconcile
    while True:
        try:
            if not runner.restarting and not failsafe.state.safe_mode:
                with database.session_scope() as db:
                    active = db.scalars(select(WorkflowExecution.id).where(
                        WorkflowExecution.is_chaos.is_(False),
                        WorkflowExecution.status.in_([ExecutionStatus.RUNNING.value,
                                                      ExecutionStatus.WAITING_RECONNECT.value]))).all()
                alive = {ex_id: runner.alive(ex_id) for ex_id in active}
                for ex_id, why in failsafe.find_stalled(list(active), alive):
                    task = runner.tasks.pop(ex_id, None)
                    if task is not None and not task.done():
                        task.cancel()
                    failsafe.forget(ex_id)
                    failsafe.state.watchdog_restarts += 1
                    failsafe.state.last_watchdog_action = f"{ex_id}: {why}"
                    failsafe.state.note("watchdog", f"{why} for {ex_id} -> restarted the worker (reconciled first)", "warn")
                    from app.services import audit
                    audit.record("system", "watchdog_restart", ex_id, reason=why)
                    with database.session_scope() as db:
                        ex = db.get(WorkflowExecution, ex_id)
                        journal.log(db, ex_id, f"🐶 Watchdog: {why}. Starting a fresh worker.", "warn")
                        db.commit()
                        if ex.status == ExecutionStatus.RUNNING.value:
                            reconcile(db, ex, trigger="watchdog_restart")
                    runner.ensure_running(ex_id)
                    await manager.broadcast(ex_id)
                for ex_id in [k for k in failsafe.state.heartbeats if k not in active]:
                    failsafe.forget(ex_id)
            if failsafe.backup_due() and not failsafe.state.fault_db_down:
                failsafe.make_backup("scheduled")
        except asyncio.CancelledError:
            raise
        except Exception:
            log.exception("watchdog tick failed")
        await asyncio.sleep(period_s)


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
                from app.services import audit
                audit.record("autopilot", "session_started", ex_id)
                runner.ensure_running(ex_id)
                await manager.broadcast(ex_id)
        except asyncio.CancelledError:
            raise
        except Exception:  # never let the scheduler die
            log.exception("autopilot tick failed")
        await asyncio.sleep(period_s)
