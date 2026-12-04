"""Server maintenance auto-wait, Autopilot scheduler, templates and run reports."""
from datetime import timedelta

from app.core.enums import ExecutionStatus
from app.models import RecoveryEvent, utcnow
from app.services import autopilot, reports, workflow_engine
from app.services import execution_engine as engine

from .helpers import cursor_at, duplicate_keys, reload, run_until


def test_maintenance_waits_with_backoff_and_resumes_by_itself(db, workflow, sim):
    ex = engine.start_execution(db, workflow.id)
    run_until(db, ex.id, cursor_at("deploy", 2))
    sim.start_maintenance(3)
    outcomes = [engine.run_step(db, ex.id) for _ in range(12)]
    assert "waiting_maintenance" in outcomes
    assert reload(db, ex.id).status == ExecutionStatus.RUNNING.value   # never paused
    waits = db.query(RecoveryEvent).filter_by(execution_id=ex.id, decision="WAIT").all()
    assert len(waits) == 1
    engine.run_until_idle(db, ex.id)
    ex = reload(db, ex.id)
    assert ex.status == ExecutionStatus.COMPLETED.value
    assert sim.raw()["deploy_count"] == 3 and duplicate_keys(sim) == []


def test_endless_maintenance_pauses_after_the_retry_limit(db, workflow, sim):
    ex = engine.start_execution(db, workflow.id)
    run_until(db, ex.id, cursor_at("deploy", 1))
    sim.start_maintenance(100)
    engine.run_until_idle(db, ex.id, 500)
    ex = reload(db, ex.id)
    assert ex.status == ExecutionStatus.PAUSED.value
    assert "maintenance" in ex.pause_reason


def test_autopilot_starts_due_sessions_one_at_a_time(db, workflow, sim):
    sch = autopilot.create(db, "Night farming", workflow.id, "every", 10, 2, None)
    started = autopilot.run_due(db)
    assert len(started) == 1
    assert sch.sessions_done == 1 and sch.next_run_at > utcnow()
    # busy: a run is active, nothing new starts even when due
    sch.next_run_at = utcnow() - timedelta(seconds=1)
    db.commit()
    assert autopilot.run_due(db) == []
    engine.run_until_idle(db, started[0])
    assert autopilot.run_due(db) != []           # second session
    assert sch.enabled is False                  # 2/2 done


def test_templates_create_valid_workflows(db):
    for key in workflow_engine.TEMPLATES:
        workflow_engine.validate_graph(workflow_engine.template_graph(key))
    g = workflow_engine.template_graph("trophy_push_5")
    cond = next(n for n in g["nodes"] if n["id"] == "loot_ok")
    assert cond["data"]["config"]["value"] == 500000 and cond["data"]["config"]["adaptive"] is False


def test_report_counts_automation_value(db, workflow, sim):
    ex = engine.start_execution(db, workflow.id)
    run_until(db, ex.id, cursor_at("deploy", 2))
    sim.reject_next("deploy_troops")
    engine.run_until_idle(db, ex.id)
    r = reports.build(db, reload(db, ex.id))
    assert r["raids_completed"] == 3 and len(r["raids"]) == 3
    assert r["decisions"].get("REROUTE") == 1
    assert r["recoveries_automatic"] >= 1 and r["human_interventions"] == 0
    assert r["duplicate_actions"] == 0
    assert r["loot"]["gold"] > 0
