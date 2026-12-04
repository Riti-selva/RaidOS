"""Real network mode: the live village is played through the HTTP game server."""
import httpx
import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.core.enums import ExecutionStatus, StepStatus
from app.services import execution_engine as engine
from app.services import journal, remote_game
from app.services.simulator import LocalSimulator, Simulator
from game_server.server import create_app

from .helpers import cursor_at, latest_is, reload, run_until


class Link:
    """A switchable network link to the in-process game server."""

    def __init__(self):
        self.server = TestClient(create_app(), base_url="http://game")
        self.down = False
        self.break_after_perform = False

    def handler(self, request: httpx.Request) -> httpx.Response:
        if self.down:
            raise httpx.ConnectError("connection refused", request=request)
        r = self.server.post(request.url.path, content=request.content, headers={"content-type": "application/json"})
        if self.break_after_perform and request.url.path.endswith("/perform"):
            self.break_after_perform = False
            raise httpx.ReadError("connection reset while waiting for the answer", request=request)
        return httpx.Response(r.status_code, content=r.content, headers={"content-type": "application/json"})


@pytest.fixture()
def link(db):
    l = Link()
    settings.game_server_url = "http://game"
    remote_game.client_override = httpx.Client(transport=httpx.MockTransport(l.handler), base_url="http://game")
    yield l
    settings.game_server_url = ""
    remote_game.client_override = None
    remote_game._last_snapshot.clear()


def dups():
    return [k for k, c in LocalSimulator("main").raw()["key_counts"].items() if c > 1]


def test_main_village_is_remote(link):
    assert type(Simulator("main")).__name__ == "RemoteSimulator"
    assert type(Simulator("chaos-x")).__name__ == "LocalSimulator"   # replays stay in-process


def test_full_run_over_the_network(db, workflow, link):
    ex = engine.start_execution(db, workflow.id)
    engine.run_until_idle(db, ex.id)
    ex = reload(db, ex.id)
    assert ex.status == ExecutionStatus.COMPLETED.value and ex.raids_completed == 3
    assert LocalSimulator("main").raw()["deploy_count"] == 3 and dups() == []


def test_game_server_goes_down_mid_battle_and_comes_back(db, workflow, link):
    ex = engine.start_execution(db, workflow.id)
    run_until(db, ex.id, latest_is("record_result", 2))
    battle = LocalSimulator("main").peek()["battle_id"]
    link.down = True                                   # the server process is gone
    assert engine.run_step(db, ex.id) == "disconnected"
    assert Simulator("main").peek()["display_state"] == "CONNECTION_LOST"
    assert engine.run_step(db, ex.id) == "waiting_reconnect"
    link.down = False                                  # server restarted
    assert engine.run_step(db, ex.id) == "reconnected"
    engine.run_until_idle(db, ex.id)
    assert reload(db, ex.id).status == ExecutionStatus.COMPLETED.value
    assert battle in LocalSimulator("main").raw()["collected_battles"]
    assert dups() == []


def test_connection_breaks_after_sending_deploy_is_never_resent(db, workflow, link):
    ex = engine.start_execution(db, workflow.id)
    run_until(db, ex.id, cursor_at("deploy", 2))
    link.break_after_perform = True                    # applied on the server, answer lost
    assert engine.run_step(db, ex.id) == "unknown_outcome"
    step = journal.latest_step(db, ex.id)
    assert step.status == StepStatus.UNKNOWN.value
    engine.run_until_idle(db, ex.id)
    assert LocalSimulator("main").key_count(step.idempotency_key) == 1
    assert reload(db, ex.id).status == ExecutionStatus.COMPLETED.value and dups() == []
