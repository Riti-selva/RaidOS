"""API smoke tests through FastAPI's TestClient."""
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services.workflow_engine import sample_graph


@pytest.fixture()
def client(db):
    with TestClient(app) as c:
        yield c


def test_sample_workflow_available(client):
    workflows = client.get("/api/workflows").json()
    assert any(w["is_sample"] and w["version_number"] == 1 for w in workflows)


def test_create_and_update_workflow_versions(client):
    r = client.post("/api/workflows", json={"name": "Mine", "graph": sample_graph(2)})
    assert r.status_code == 201
    wf_id = r.json()["workflow"]["id"]
    r = client.put(f"/api/workflows/{wf_id}", json={"graph": sample_graph(4)})
    assert r.json()["version_number"] == 2
    versions = client.get(f"/api/workflows/{wf_id}/versions").json()
    assert [v["version_number"] for v in versions] == [2, 1]


def test_invalid_input_is_rejected(client):
    assert client.post("/api/workflows", json={"name": "", "graph": {"nodes": [], "edges": []}}).status_code == 422
    r = client.post("/api/workflows", json={"name": "x", "graph": {"nodes": [], "edges": []}})
    assert r.status_code == 400
    assert client.post("/api/sessions/nope/set-status", json={"status": "MAYBE"}).status_code == 422


def test_chaos_replay_endpoint(client):
    r = client.post("/api/chaos/replay", json={"chaos_type": "backend_restart"})
    body = r.json()
    assert body["passed"] is True
    assert body["report"]["recovery_decision"] == "COMPLETE"
    assert body["report"]["action_repeated"] is False
    assert len(client.get("/api/chaos/history").json()) == 1


def test_dashboard_stats(client):
    stats = client.get("/api/dashboard/stats").json()
    assert stats["total_workflows"] >= 1
    assert stats["system"]["mode"].startswith("SIMULATOR")
