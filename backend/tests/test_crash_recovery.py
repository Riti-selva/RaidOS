"""
Backend restart / worker crash recovery and duplicate-action prevention.

THE most important property of RaidOS: an action that was already performed
is never performed again after a crash.
"""
import pytest

from app.core.enums import ExecutionStatus, StepStatus
from app.models import RecoveryEvent
from app.services import execution_engine as engine
from app.services import journal

from .helpers import cursor_at, duplicate_keys, latest_is, reload, run_until


def _crash_at_deploy(db, ex_id, fault):
    ex = reload(db, ex_id)
    ex.fault_injection = f"{fault}:execute_deployment"
    db.commit()
    with pytest.raises(engine.SimulatedCrash):
        engine.run_until_idle(db, ex_id, 20)


def test_crash_after_action_is_not_repeated_after_restart(db, workflow, sim):
    ex = engine.start_execution(db, workflow.id)
    run_until(db, ex.id, cursor_at("deploy", 2))
    _crash_at_deploy(db, ex.id, "crash_after_action")

    step = journal.latest_step(db, ex.id)
    assert step.status == StepStatus.STARTED.value      # journal never got COMPLETED
    assert sim.key_count(step.idempotency_key) == 1     # but the simulator applied it
    deploys = sim.raw()["deploy_count"]

    # --- backend restart -------------------------------------------------
    db.expire_all()
    engine.startup_recovery(db)
    ev = db.query(RecoveryEvent).filter_by(execution_id=ex.id, trigger="backend_restart").one()
    assert ev.decision == "COMPLETE"
    assert ev.action_repeated is False
    assert sim.raw()["deploy_count"] == deploys          # nothing re-sent

    engine.run_until_idle(db, ex.id)
    ex = reload(db, ex.id)
    assert ex.status == ExecutionStatus.COMPLETED.value
    assert sim.raw()["deploy_count"] == 3
    assert duplicate_keys(sim) == []


def test_previously_verified_action_never_executed_again_after_crash(db, workflow, sim):
    ex = engine.start_execution(db, workflow.id)
    run_until(db, ex.id, latest_is("execute_deployment", 1, StepStatus.VERIFIED.value))
    verified = journal.latest_step(db, ex.id)
    assert verified.status == StepStatus.VERIFIED.value

    # crash at the very next simulator action, then restart
    ex = reload(db, ex.id)
    ex.fault_injection = "crash_after_action"
    db.commit()
    with pytest.raises(engine.SimulatedCrash):
        engine.run_until_idle(db, ex.id, 20)
    db.expire_all()
    engine.startup_recovery(db)
    engine.run_until_idle(db, ex.id)

    assert sim.key_count(verified.idempotency_key) == 1
    assert duplicate_keys(sim) == []
    assert reload(db, ex.id).status == ExecutionStatus.COMPLETED.value


def test_worker_interruption_before_send_retries_safely(db, workflow, sim):
    ex = engine.start_execution(db, workflow.id)
    run_until(db, ex.id, cursor_at("deploy", 2))
    _crash_at_deploy(db, ex.id, "crash_before_action")
    step = journal.latest_step(db, ex.id)
    assert step.status == StepStatus.STARTED.value
    assert sim.key_count(step.idempotency_key) == 0  # never reached the simulator

    db.expire_all()
    engine.startup_recovery(db)
    ev = db.query(RecoveryEvent).filter_by(execution_id=ex.id, trigger="backend_restart").one()
    assert ev.decision == "RETRY"  # proven not applied -> safe retry with SAME key

    engine.run_until_idle(db, ex.id)
    assert sim.key_count(step.idempotency_key) == 1
    assert sim.raw()["deploy_count"] == 3
    assert reload(db, ex.id).status == ExecutionStatus.COMPLETED.value


def test_delayed_response_is_verified_not_resent(db, workflow, sim):
    ex = engine.start_execution(db, workflow.id)
    run_until(db, ex.id, cursor_at("deploy", 2))
    sim.delay_next_response()
    assert engine.run_step(db, ex.id) == "unknown_outcome"
    step = journal.latest_step(db, ex.id)
    assert step.status == StepStatus.UNKNOWN.value

    engine.run_until_idle(db, ex.id)
    decisions = [e.decision for e in db.query(RecoveryEvent).filter_by(execution_id=ex.id)]
    assert "VERIFY" in decisions and "COMPLETE" in decisions
    assert sim.key_count(step.idempotency_key) == 1
    assert reload(db, ex.id).status == ExecutionStatus.COMPLETED.value


def test_restart_recovers_state_from_sqlite_only(db, workflow, sim):
    """Close every session (= lose all memory). The journal is still there."""
    from app.database import db as database
    ex = engine.start_execution(db, workflow.id)
    run_until(db, ex.id, cursor_at("home", 1))
    ex_id = ex.id
    db.close()
    with database.session_scope() as fresh:
        resumed = engine.startup_recovery(fresh)
        assert ex_id in resumed
        engine.run_until_idle(fresh, ex_id)
        assert reload(fresh, ex_id).status == ExecutionStatus.COMPLETED.value
        assert reload(fresh, ex_id).raids_completed == 3
