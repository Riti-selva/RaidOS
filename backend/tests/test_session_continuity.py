"""Session Continuity Manager: disconnect, reconnect and the three cases."""
from app.core.enums import ConnectionStatus, ExecutionStatus, RecoveryStatus
from app.services import execution_engine as engine
from app.services import journal
from app.services.session_manager import reconnect

from .helpers import duplicate_keys, latest_is, reload, run_until


def _disconnect_mid_battle(db, workflow, sim, raid=2):
    ex = engine.start_execution(db, workflow.id)
    run_until(db, ex.id, latest_is("record_result", raid))
    engine.run_step(db, ex.id)  # battle progresses
    assert sim.peek()["state"] == "BATTLE_ACTIVE"
    sim.set_network(False)
    assert engine.run_step(db, ex.id) == "disconnected"
    return reload(db, ex.id)


def test_disconnect_stops_actions_and_persists_journal(db, workflow, sim):
    ex = _disconnect_mid_battle(db, workflow, sim)
    session = journal.get_session(db, ex.id)
    assert ex.status == ExecutionStatus.WAITING_RECONNECT.value
    assert session.connection_status == ConnectionStatus.DISCONNECTED.value
    assert session.recovery_status == RecoveryStatus.WAITING_FOR_CONNECTION.value
    events_before = sim.raw()["event_seq"]
    for _ in range(5):
        assert engine.run_step(db, ex.id) == "waiting_reconnect"
    assert sim.raw()["event_seq"] == events_before  # no new actions issued


def test_case1_same_session_active_resumes_same_battle(db, workflow, sim):
    ex = _disconnect_mid_battle(db, workflow, sim)
    battle = journal.get_session(db, ex.id).raid_id
    sim.set_session_status("ACTIVE")
    summary = reconnect(db, ex)
    assert summary["case"] == "CASE_1_SAME_SESSION_ACTIVE"
    assert summary["decision"] == "RESUME"
    engine.run_until_idle(db, ex.id)
    ex = reload(db, ex.id)
    assert ex.status == ExecutionStatus.COMPLETED.value
    assert sim.raw()["deploy_count"] == 3  # the same battle was finished, not redeployed
    assert battle in sim.raw()["collected_battles"]
    assert duplicate_keys(sim) == []


def test_case2_session_ended_records_verified_result(db, workflow, sim):
    ex = _disconnect_mid_battle(db, workflow, sim)
    sim.set_session_status("ENDED")
    summary = reconnect(db, ex)
    assert summary["case"] == "CASE_2_SESSION_ENDED"
    assert summary["decision"] == "COMPLETE"
    engine.run_until_idle(db, ex.id)
    ex = reload(db, ex.id)
    assert ex.status == ExecutionStatus.COMPLETED.value
    assert ex.raids_completed == 3
    assert sim.raw()["deploy_count"] == 3
    assert duplicate_keys(sim) == []


def test_case3_unknown_session_pauses_and_never_starts_new_raid(db, workflow, sim):
    ex = _disconnect_mid_battle(db, workflow, sim)
    sim.set_session_status("UNKNOWN")
    summary = reconnect(db, ex)
    assert summary["case"] == "CASE_3_UNKNOWN"
    assert summary["decision"] == "PAUSE"
    ex = reload(db, ex.id)
    assert ex.status == ExecutionStatus.PAUSED.value
    assert ex.manual_verification_required
    deploys = sim.raw()["deploy_count"]
    for _ in range(10):
        engine.run_step(db, ex.id)
    assert sim.raw()["deploy_count"] == deploys

    # manual verification: operator confirms the battle is still active
    sim.set_session_status("ACTIVE")
    assert reconnect(db, reload(db, ex.id))["decision"] == "RESUME"
    engine.run_until_idle(db, ex.id)
    assert reload(db, ex.id).status == ExecutionStatus.COMPLETED.value
    assert duplicate_keys(sim) == []


def test_auto_reconnect_when_network_returns(db, workflow, sim):
    ex = _disconnect_mid_battle(db, workflow, sim)
    sim.set_network(True)  # link comes back by itself
    assert engine.run_step(db, ex.id) == "reconnected"
    engine.run_until_idle(db, ex.id)
    assert reload(db, ex.id).status == ExecutionStatus.COMPLETED.value


def test_disconnect_while_sending_action_is_reconciled(db, workflow, sim):
    """Connection drops exactly when a deploy is sent: outcome unknown -> reconcile."""
    from .helpers import cursor_at
    ex = engine.start_execution(db, workflow.id)
    run_until(db, ex.id, cursor_at("deploy", 1))
    sim.set_network(False)
    engine.run_step(db, ex.id)
    assert reload(db, ex.id).status == ExecutionStatus.WAITING_RECONNECT.value
    reconnect(db, reload(db, ex.id))
    engine.run_until_idle(db, ex.id)
    assert reload(db, ex.id).status == ExecutionStatus.COMPLETED.value
    assert duplicate_keys(sim) == []
