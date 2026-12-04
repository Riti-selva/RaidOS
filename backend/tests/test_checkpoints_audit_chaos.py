"""Persistent checkpoints, audit trail and configurable chaos scenarios."""
from fastapi.testclient import TestClient

from app.core.enums import ExecutionStatus
from app.main import app
from app.models import AuditLog, Checkpoint, ExecutionStep, RecoveryEvent
from app.services import chaos_engine
from app.services import execution_engine as engine

from .helpers import cursor_at, reload, run_until


def test_a_checkpoint_is_written_after_every_raid(db, workflow, sim):
    ex = engine.start_execution(db, workflow.id)
    engine.run_until_idle(db, ex.id)
    cps = db.query(Checkpoint).filter_by(execution_id=ex.id).order_by(Checkpoint.id).all()
    assert [c.raid_number for c in cps] == [1, 2, 3]
    assert [c.raids_completed for c in cps] == [1, 2, 3]
    assert cps[-1].data["loot_total"]["gold"] > 0 and cps[-1].data["version"] == 1


def test_journal_behind_its_checkpoint_pauses_on_restart(db, workflow, sim):
    ex = engine.start_execution(db, workflow.id)
    run_until(db, ex.id, cursor_at("check_army", 3))       # two raids done, two checkpoints
    # simulate a journal restored from an OLD backup: the last raid's steps are gone
    cp = db.query(Checkpoint).filter_by(execution_id=ex.id).order_by(Checkpoint.id.desc()).first()
    db.query(ExecutionStep).filter(ExecutionStep.execution_id == ex.id, ExecutionStep.seq > cp.step_seq - 30).delete()
    ex = reload(db, ex.id)
    ex.raids_completed = 1
    db.commit()
    resumed = engine.startup_recovery(db)
    ex = reload(db, ex.id)
    assert ex.id not in resumed
    assert ex.status == ExecutionStatus.PAUSED.value and ex.manual_verification_required
    assert db.query(RecoveryEvent).filter_by(execution_id=ex.id, trigger="checkpoint_mismatch").count() == 1


def test_operator_actions_are_audited(db, workflow):
    with TestClient(app) as c:
        r = c.post("/api/executions/start", json={"workflow_id": workflow.id, "reset_simulator": True})
        ex_id = r.json()["data"]["id"]
        c.post(f"/api/executions/{ex_id}/pause")
        c.post("/api/executions/nope-123/pause")              # rejected action is audited too
        c.put("/api/settings", json={"sound": False})
        rows = c.get("/api/dashboard/audit").json()
    actions = [(r["action"], r["target"], r["outcome"]) for r in rows]
    assert ("executions.start", None, "ok") in actions
    assert ("executions.pause", ex_id, "ok") in actions
    assert any(a == "executions.pause" and o == "rejected" for a, _, o in actions)
    assert ("settings.update", None, "ok") in actions
    assert any(r["actor"] == "system" and r["action"] == "startup_recovery" for r in rows)
    assert db.query(AuditLog).count() == len(rows)


def test_configurable_chaos_scenarios(db):
    # failure in a different raid of a longer workflow
    t = chaos_engine.replay(db, "network_disconnect", raids=5, at_raid=4)
    assert t.passed and t.report["raids_completed"] == 5 and t.report["injected_at"]["raid"] == 4
    # maintenance longer than the retry limit -> safe pause, never an unsafe action
    t = chaos_engine.replay(db, "server_maintenance", intensity=12)
    assert t.passed and t.report["final_status"] == "PAUSED" and not t.report["action_repeated"]
    # every game restart fails -> manual intervention
    t = chaos_engine.replay(db, "game_freeze", restart_failures=5)
    assert t.passed and t.report["final_status"] == "PAUSED"
    assert t.report["config"]["restart_failures"] == 5


def test_configurable_chaos_validates_input(db):
    import pytest
    with pytest.raises(ValueError):
        chaos_engine.replay(db, "low_loot", raids=3, at_raid=5)
    with TestClient(app) as c:
        assert c.post("/api/chaos/custom", json={"chaos_type": "low_loot", "raids": 99}).status_code == 422
        r = c.post("/api/chaos/custom", json={"chaos_type": "low_loot", "raids": 4, "at_raid": 1, "intensity": 5, "seed": 11})
        assert r.status_code == 200 and r.json()["passed"]
