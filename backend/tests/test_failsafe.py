"""Failsafe: what RaidOS does when its OWN parts fail."""
import asyncio

import pytest

from app.core.config import settings
from app.core.enums import ExecutionStatus
from app.services import execution_engine as engine
from app.services import failsafe
from app.services.runner import Runner

from .helpers import reload


@pytest.fixture(autouse=True)
def clean_failsafe():
    failsafe.state = failsafe.FailsafeState()
    yield
    failsafe.state = failsafe.FailsafeState()


def test_watchdog_finds_dead_and_frozen_workers():
    failsafe.heartbeat("a"); failsafe.heartbeat("b")
    now = failsafe.state.heartbeats["a"] + 20
    failsafe.state.heartbeats["a"] = now - 1          # fresh
    stalled = dict(failsafe.find_stalled(["a", "b", "c"], {"a": True, "b": True, "c": False}, now))
    assert "a" not in stalled
    assert "frozen" in stalled["b"]                    # heartbeat 20 s old
    assert "not running" in stalled["c"]               # task dead


def test_database_outage_enters_safe_mode_and_recovers(db):
    failsafe.state.fault_db_down = True
    with pytest.raises(failsafe.DatabaseUnavailable):
        failsafe.guard_database()
    assert failsafe.state.safe_mode
    failsafe.state.fault_db_down = False
    failsafe.state.next_db_probe_at = 0
    with pytest.raises(failsafe.Recovered):
        failsafe.guard_database()
    assert not failsafe.state.safe_mode
    failsafe.guard_database()                          # healthy: no exception


def test_no_journal_no_action(db, workflow, sim):
    """While the journal can't be written, the worker sends NOTHING to the game."""
    settings.step_delay_ms = 0
    ex = engine.start_execution(db, workflow.id)
    failsafe.state.fault_db_down = True
    events_before = sim.raw()["event_seq"]

    async def scenario():
        r = Runner()
        r.ensure_running(ex.id)
        await asyncio.sleep(0.4)
        assert sim.raw()["event_seq"] == events_before    # no game actions in safe mode
        failsafe.state.fault_db_down = False
        failsafe.state.next_db_probe_at = 0
        for _ in range(400):
            await asyncio.sleep(0.01)
            if sim.raw()["event_seq"] > events_before:
                break
        r.stop_all()

    asyncio.run(scenario())
    assert sim.raw()["event_seq"] > events_before          # resumed after the outage
    assert reload(db, ex.id).status in (ExecutionStatus.RUNNING.value, ExecutionStatus.COMPLETED.value)
    from app.models import RecoveryEvent
    assert db.query(RecoveryEvent).filter_by(execution_id=ex.id, trigger="database_outage").count() == 1


def test_backup_and_integrity(db):
    result = failsafe.make_backup("test")
    assert result["ok"] and (failsafe.backup_dir() / result["file"]).exists()
    assert failsafe.integrity_check()["ok"]
    assert failsafe.list_backups()[0]["file"] == result["file"]
