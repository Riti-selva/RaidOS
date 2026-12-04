"""Plan B (alternative moves) and the adaptive loot threshold."""
import pytest

from app.core.enums import ExecutionStatus, StepStatus
from app.models import RecoveryEvent
from app.services import execution_engine as engine
from app.services import journal
from app.services.workflow_engine import adaptive_target, create_workflow, sample_graph

from .helpers import cursor_at, duplicate_keys, reload, run_until, steps


def _reroutes(db, ex_id):
    return db.query(RecoveryEvent).filter_by(execution_id=ex_id, decision="REROUTE").all()


def test_rejected_deploy_takes_plan_b_and_finds_another_base(db, workflow, sim):
    ex = engine.start_execution(db, workflow.id)
    run_until(db, ex.id, cursor_at("deploy", 2))
    sim.reject_next("deploy_troops")
    assert engine.run_step(db, ex.id) == "rerouted"

    ex = reload(db, ex.id)
    assert ex.status == ExecutionStatus.RUNNING.value
    assert ex.current_node_key == "search"          # Plan B branch of the deploy node
    assert len(_reroutes(db, ex.id)) == 1

    engine.run_until_idle(db, ex.id)
    ex = reload(db, ex.id)
    assert ex.status == ExecutionStatus.COMPLETED.value
    assert ex.raids_completed == 3
    assert sim.raw()["deploy_count"] == 3           # the rejected deploy never counted
    assert duplicate_keys(sim) == []


def test_rerouted_step_is_never_resent_after_a_crash(db, workflow, sim):
    ex = engine.start_execution(db, workflow.id)
    run_until(db, ex.id, cursor_at("deploy", 2))
    sim.reject_next("deploy_troops")
    engine.run_step(db, ex.id)
    rejected = journal.latest_step(db, ex.id)
    assert rejected.status == StepStatus.FAILED.value

    # backend restart right after the reroute
    db.expire_all()
    engine.startup_recovery(db)
    restart = db.query(RecoveryEvent).filter_by(execution_id=ex.id, trigger="backend_restart").one()
    assert restart.decision == "RESUME"             # nothing pending, no retry of the rejected deploy

    engine.run_until_idle(db, ex.id)
    assert sim.key_count(rejected.idempotency_key) == 0
    assert reload(db, ex.id).status == ExecutionStatus.COMPLETED.value


def test_non_critical_step_is_skipped(db, workflow, sim):
    ex = engine.start_execution(db, workflow.id)
    run_until(db, ex.id, cursor_at("resources", 1))
    sim.reject_next("manage_resources", "Not enough builders available")
    assert engine.run_step(db, ex.id) == "rerouted"
    assert reload(db, ex.id).current_node_key == "repeat"   # skipped to the normal next step
    engine.run_until_idle(db, ex.id)
    assert reload(db, ex.id).status == ExecutionStatus.COMPLETED.value


def test_without_plan_b_the_workflow_pauses(db, sim):
    graph = sample_graph(2)
    graph["edges"] = [e for e in graph["edges"] if e.get("sourceHandle") != "fallback"]
    for n in graph["nodes"]:
        n["data"]["config"].pop("on_failure", None)
    wf = create_workflow(db, "No plan B", "", graph)
    ex = engine.start_execution(db, wf.id)
    run_until(db, ex.id, cursor_at("deploy", 1))
    sim.reject_next("deploy_troops")
    assert engine.run_step(db, ex.id) == "paused"
    assert reload(db, ex.id).status == ExecutionStatus.PAUSED.value


def test_reroute_limit_pauses_instead_of_looping(db, workflow, sim):
    ex = engine.start_execution(db, workflow.id)
    for _ in range(6):
        run_until(db, ex.id, cursor_at("deploy", 1))
        if reload(db, ex.id).status != ExecutionStatus.RUNNING.value:
            break
        sim.reject_next("deploy_troops")
        engine.run_step(db, ex.id)
    ex = reload(db, ex.id)
    assert ex.status == ExecutionStatus.PAUSED.value
    assert "Plan B already used" in ex.pause_reason
    assert sim.raw()["deploy_count"] == 0


def test_adaptive_threshold_relaxes_down_to_the_floor():
    cfg = {"value": 800000, "adaptive": True, "relax_after": 4, "relax_pct": 5, "floor": 650000}
    assert adaptive_target(cfg, 3) == (800000, False)
    assert adaptive_target(cfg, 4) == (760000, True)
    assert adaptive_target(cfg, 6) == (680000, True)
    assert adaptive_target(cfg, 20) == (650000, True)
    assert adaptive_target({"value": 800000}, 20) == (800000, False)


def test_dry_spell_deploys_after_relaxing(db, workflow, sim):
    ex = engine.start_execution(db, workflow.id)
    sim.force_mediocre_loot(8)
    engine.run_until_idle(db, ex.id)
    assert reload(db, ex.id).status == ExecutionStatus.COMPLETED.value
    texts = [(c.evidence or {}).get("verification", "") for c in steps(db, ex.id, "condition")]
    assert any("adaptive" in t and t.endswith("True") for t in texts)


def test_plan_b_policy_needs_a_connection(db):
    graph = sample_graph(2)
    graph["edges"] = [e for e in graph["edges"] if e.get("sourceHandle") != "fallback"]
    with pytest.raises(ValueError, match="Plan B"):
        create_workflow(db, "broken", "", graph)
