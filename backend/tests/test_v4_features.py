"""Game app crash/freeze recovery, worker fencing, live changes, Saga rollback,
human-in-the-loop, timeouts and analytics."""
import pytest

from app.core.config import settings
from app.core.enums import ExecutionStatus, StepStatus
from app.models import RecoveryEvent
from app.services import analytics, journal, operator
from app.services import execution_engine as engine

from .helpers import cursor_at, duplicate_keys, latest_is, reload, run_until


def _decisions(db, ex_id):
    return [e.decision for e in db.query(RecoveryEvent).filter_by(execution_id=ex_id)]


def test_game_crash_right_after_deploy_is_restarted_and_not_resent(db, workflow, sim):
    ex = engine.start_execution(db, workflow.id)
    run_until(db, ex.id, cursor_at("deploy", 2))
    sim.crash_app(after_next_action=True)
    engine.run_step(db, ex.id)                     # deploy applied, then the app crashes
    deploy = journal.latest_step(db, ex.id)
    assert sim.key_count(deploy.idempotency_key) == 1
    engine.run_until_idle(db, ex.id)
    assert "RESTART" in _decisions(db, ex.id) and "COMPLETE" in _decisions(db, ex.id)
    assert reload(db, ex.id).status == ExecutionStatus.COMPLETED.value
    assert sim.key_count(deploy.idempotency_key) == 1 and duplicate_keys(sim) == []


def test_game_freeze_mid_battle_rejoins_same_battle(db, workflow, sim):
    ex = engine.start_execution(db, workflow.id)
    run_until(db, ex.id, latest_is("record_result", 2))
    battle = sim.peek()["battle_id"]
    sim.freeze_app()
    engine.run_until_idle(db, ex.id)
    assert "RESTART" in _decisions(db, ex.id)
    assert battle in sim.raw()["collected_battles"]
    assert sim.raw()["deploy_count"] == 3 and reload(db, ex.id).status == ExecutionStatus.COMPLETED.value


def test_game_that_will_not_restart_pauses_for_a_person(db, workflow, sim):
    ex = engine.start_execution(db, workflow.id)
    run_until(db, ex.id, cursor_at("search", 1))
    sim.fail_next_restarts(10)
    sim.crash_app()
    engine.run_until_idle(db, ex.id, 50)
    ex = reload(db, ex.id)
    assert ex.status == ExecutionStatus.PAUSED.value and ex.manual_verification_required
    assert "could not be restarted" in ex.pause_reason


def test_outdated_worker_is_fenced_out(db, workflow, sim):
    ex = engine.start_execution(db, workflow.id)
    old = engine.acquire_lease(db, ex.id, "worker-old")
    new = engine.acquire_lease(db, ex.id, "worker-new")     # watchdog handed the run to a new worker
    assert new == old + 1
    with pytest.raises(engine.FencedOut):
        engine.run_step(db, ex.id, fence=old)
    with pytest.raises(engine.FencedOut):
        engine.renew_lease(db, ex.id, old)
    assert engine.run_step(db, ex.id, fence=new)            # the new owner may act


def test_live_change_applies_to_run_but_not_to_version(db, workflow, sim):
    ex = engine.start_execution(db, workflow.id)
    operator.modify(db, ex, {"loot_threshold": 400000, "total_raids": 2, "strategy": "air"})
    engine.run_until_idle(db, ex.id)
    ex = reload(db, ex.id)
    assert ex.raids_completed == 2 and ex.status == ExecutionStatus.COMPLETED.value
    texts = [(s.evidence or {}).get("verification", "") for s in journal_steps(db, ex.id, "condition")]
    assert any("400,000" in t for t in texts)
    graph = journal.get_graph(db, ex)                        # pinned version untouched
    cond = next(n for n in graph["nodes"] if n["id"] == "loot_ok")
    assert cond["data"]["config"]["value"] == 800000
    with pytest.raises(ValueError):
        operator.modify(db, ex, {"loot_threshold": -5})


def journal_steps(db, ex_id, node_type):
    from .helpers import steps
    return steps(db, ex_id, node_type)


def test_saga_rollback_refunds_resources_and_is_idempotent(db, workflow, sim):
    ex = engine.start_execution(db, workflow.id)
    run_until(db, ex.id, cursor_at("repeat", 1))            # manage_resources (spend 50K gold) verified
    gold_after_spend = sim.raw()["resources"]["gold"]
    engine.pause(db, reload(db, ex.id))
    r = operator.rollback(db, reload(db, ex.id))
    assert r["ok"] and any("refund" in u for u in r["undone"])
    assert any("cannot be undone" in k for k in r["kept"])  # the battle stays
    assert sim.raw()["resources"]["gold"] == gold_after_spend + 50000
    assert reload(db, ex.id).status == ExecutionStatus.STOPPED.value
    # running the rollback again never refunds twice
    ex = reload(db, ex.id)
    r2 = operator.rollback(db, ex)
    assert r2["undone"] == [] and sim.raw()["resources"]["gold"] == gold_after_spend + 50000
    assert "ROLLBACK" in _decisions(db, ex.id)


def test_human_in_the_loop_confirm_done_and_not_done(db, workflow, sim):
    ex = engine.start_execution(db, workflow.id)
    run_until(db, ex.id, cursor_at("deploy", 1))
    sim.delay_next_response()
    engine.run_step(db, ex.id)                              # deploy applied, answer lost -> UNKNOWN
    ex = reload(db, ex.id)
    engine.pause(db, ex)
    ex.status = ExecutionStatus.PAUSED.value
    db.commit()
    r = operator.decide(db, reload(db, ex.id), "confirm_done")
    assert r["decision"] == "COMPLETE"
    step = next(s for s in journal_steps(db, ex.id, "execute_deployment"))
    assert step.status == StepStatus.VERIFIED.value and sim.key_count(step.idempotency_key) == 1
    engine.run_until_idle(db, ex.id)
    assert reload(db, ex.id).status == ExecutionStatus.COMPLETED.value and duplicate_keys(sim) == []


def test_execution_timeout_pauses(db, workflow, sim):
    old = settings.execution_timeout_min
    settings.execution_timeout_min = 0
    try:
        ex = engine.start_execution(db, workflow.id)
        import time; time.sleep(0.05)
        engine.run_step(db, ex.id)
        assert "timeout" in reload(db, ex.id).pause_reason.lower()
    finally:
        settings.execution_timeout_min = old


def test_analytics_recovery_score(db, workflow, sim):
    ex = engine.start_execution(db, workflow.id)
    run_until(db, ex.id, cursor_at("deploy", 2))
    sim.crash_app(after_next_action=True)
    engine.run_until_idle(db, ex.id)
    a = analytics.build(db)
    assert a["recovery_score"] == 100 and a["duplicate_actions"] == 0
    assert a["duplicates_prevented"] >= 1 and a["game_restarts"] >= 1
