"""Workflow Fixate: a running execution keeps its original version."""
import pytest

from app.core.enums import ExecutionStatus
from app.models import WorkflowVersion
from app.services import execution_engine as engine
from app.services import workflow_engine
from app.services.workflow_engine import sample_graph

from .helpers import cursor_at, reload, run_until


def test_edit_during_execution_creates_new_version_and_run_stays_pinned(db, workflow, sim):
    ex = engine.start_execution(db, workflow.id)
    assert ex.version_number == 1
    run_until(db, ex.id, cursor_at("deploy", 1))

    # User edits the workflow while it runs: repeat 3 -> 5
    graph = sample_graph(5)
    v2 = workflow_engine.save_new_version(db, workflow, graph)
    assert v2.version_number == 2
    assert workflow.current_version_id == v2.id

    engine.run_until_idle(db, ex.id)
    ex = reload(db, ex.id)
    assert ex.status == ExecutionStatus.COMPLETED.value
    assert ex.version_number == 1
    assert ex.raids_completed == 3  # still the ORIGINAL 3-raid version
    # version 1 is untouched (immutable)
    v1 = db.get(WorkflowVersion, ex.version_id)
    assert [n for n in v1.graph["nodes"] if n["id"] == "repeat"][0]["data"]["config"]["count"] == 3

    # a NEW execution uses version 2
    ex2 = engine.start_execution(db, workflow.id)
    assert ex2.version_number == 2 and ex2.total_raids == 5


def test_invalid_graph_rejected(db):
    bad = {"nodes": [{"id": "a", "data": {"nodeType": "start"}}], "edges": []}
    with pytest.raises(ValueError, match="End"):
        workflow_engine.create_workflow(db, "bad", "", bad)


def test_raid_limit_enforced(db):
    graph = sample_graph(3)
    for n in graph["nodes"]:
        if n["id"] == "repeat":
            n["data"]["config"]["count"] = 9999
    with pytest.raises(ValueError, match="safety limit"):
        workflow_engine.create_workflow(db, "too many", "", graph)
