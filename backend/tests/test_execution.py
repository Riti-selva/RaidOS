"""Normal execution, multiple raids, proof verification, low loot, emergency stop."""
from app.core.enums import ExecutionStatus, StepStatus
from app.services import execution_engine as engine
from app.services import safety_manager
from app.services.workflow_engine import create_workflow, sample_graph

from .helpers import cursor_at, duplicate_keys, reload, run_until, steps


def test_normal_workflow_execution_completes(db, workflow, sim):
    ex = engine.start_execution(db, workflow.id)
    engine.run_until_idle(db, ex.id)
    ex = reload(db, ex.id)
    assert ex.status == ExecutionStatus.COMPLETED.value
    assert ex.raids_completed == 3
    # every journal step ends VERIFIED - nothing left uncertain
    assert all(s.status == StepStatus.VERIFIED.value for s in steps(db, ex.id))


def test_multiple_raids_one_deploy_per_raid(db, sim):
    wf = create_workflow(db, "Ten", "", sample_graph(10))
    ex = engine.start_execution(db, wf.id)
    engine.run_until_idle(db, ex.id, 5000)
    ex = reload(db, ex.id)
    assert ex.status == ExecutionStatus.COMPLETED.value
    assert ex.raids_completed == 10
    assert sim.raw()["deploy_count"] == 10
    assert len(steps(db, ex.id, "execute_deployment")) == 10
    assert duplicate_keys(sim) == []


def test_proof_verification_every_action_has_evidence(db, workflow, sim):
    ex = engine.start_execution(db, workflow.id)
    engine.run_until_idle(db, ex.id)
    events = sim.raw()["applied_keys"]
    for s in steps(db, ex.id):
        assert s.status == StepStatus.VERIFIED.value
        assert s.idempotency_key and s.verified_at is not None
        assert s.precondition and s.expected_result and s.verification_rule
        if s.node_type in ("execute_deployment", "record_result", "return_home", "retrain_army", "search_match"):
            # the simulator saw exactly this key, and the journal stores that event as proof
            assert s.idempotency_key in events
            assert s.evidence["simulator_event"]["event_id"] == events[s.idempotency_key]["event_id"]


def test_step_not_verified_without_evidence(db):
    from app.services.proof_engine import verify
    ok, why = verify("execute_deployment", {"state": "BATTLE_ACTIVE", "battle_id": "battle-0001"}, None)
    assert not ok and "no simulator event" in why


def test_low_loot_takes_search_again_branch(db, workflow, sim):
    ex = engine.start_execution(db, workflow.id)
    sim.force_low_loot(3)
    engine.run_until_idle(db, ex.id)
    ex = reload(db, ex.id)
    assert ex.status == ExecutionStatus.COMPLETED.value
    conditions = steps(db, ex.id, "condition")
    branches = [c.evidence["branch"] for c in conditions]
    assert branches[:3] == ["false", "false", "false"]  # 3 low-loot bases skipped
    assert "true" in branches
    assert sim.raw()["deploy_count"] == 3  # never deployed on a low-loot base


def test_emergency_stop_halts_everything(db, workflow, sim):
    ex = engine.start_execution(db, workflow.id)
    run_until(db, ex.id, cursor_at("deploy", 1))
    deploys_before = sim.raw()["deploy_count"]
    stopped = safety_manager.emergency_stop_all(db)
    assert ex.id in stopped
    for _ in range(10):
        assert engine.run_step(db, ex.id) == "idle"
    assert reload(db, ex.id).status == ExecutionStatus.STOPPED.value
    assert sim.raw()["deploy_count"] == deploys_before


def test_gem_spending_requires_manual_confirmation(db, sim):
    graph = sample_graph(1)
    for n in graph["nodes"]:
        if n["id"] == "resources":
            n["data"]["config"]["spend_gems"] = 50
    wf = create_workflow(db, "Gems", "", graph)
    ex = engine.start_execution(db, wf.id)
    engine.run_until_idle(db, ex.id)
    ex = reload(db, ex.id)
    assert ex.status == ExecutionStatus.PAUSED.value
    assert "Manual confirmation" in ex.pause_reason
    gems_before = sim.raw()["resources"]["gems"]
    engine.confirm_pending(db, ex)
    engine.run_until_idle(db, ex.id)
    assert reload(db, ex.id).status == ExecutionStatus.COMPLETED.value
    assert sim.raw()["resources"]["gems"] == gems_before - 50
