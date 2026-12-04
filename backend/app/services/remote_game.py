"""
RemoteSimulator - talks to the game server over a REAL network connection.

Same methods as the in-process simulator, so the engine does not change.
Network errors are mapped to the meanings the recovery engine needs:

  could not connect at all        -> CONNECTION_LOST   (request never arrived)
  connection broke / timed out
  while waiting for an answer     -> RESPONSE_TIMEOUT  (action MAY have been applied,
                                                        so RaidOS reconciles, never resends)
  server said "no" (HTTP 409)     -> the server's own code (popup, invalid state, ...)
"""
from __future__ import annotations

import httpx

from app.services.simulator import SimulatorError

_client: httpx.Client | None = None
client_override: httpx.Client | None = None      # tests inject a client here
_last_snapshot: dict[str, dict] = {}


def http() -> httpx.Client:
    global _client
    if client_override is not None:
        return client_override
    if _client is None:
        _client = httpx.Client(timeout=httpx.Timeout(3.0, connect=1.5))
    return _client


def offline_snapshot(sim_id: str) -> dict:
    """What RaidOS shows when the game server cannot be reached at all."""
    last = dict(_last_snapshot.get(sim_id) or {
        "sim_id": sim_id, "state": "HOME", "session_status": "UNKNOWN", "battle_id": None, "battle_progress": 0,
        "battle_result": None, "army_ready": False, "loot": None, "popup": None, "search_counter": 0,
        "battle_counter": 0, "deploy_count": 0, "response_pending": False, "forced_low_loot": 0,
        "delay_next_response": False, "recent_events": [], "maintenance": False, "reject_next": None,
        "resources": {"gold": 0, "elixir": 0, "dark_elixir": 0, "gems": 0},
    })
    last.update({"network_up": False, "display_state": "CONNECTION_LOST", "server_reachable": False})
    return last


class RemoteSimulator:
    def __init__(self, sim_id: str, base_url: str):
        self.sim_id = sim_id
        self.base_url = base_url

    def _call(self, method: str, applied_maybe: bool = False, **kwargs):
        url = f"{self.base_url}/rpc/{self.sim_id}/{method}"
        try:
            r = http().post(url, json=kwargs)
        except httpx.ConnectError as err:
            raise SimulatorError(SimulatorError.CONNECTION_LOST, f"game server unreachable: {err}") from err
        except (httpx.TimeoutException, httpx.RemoteProtocolError, httpx.ReadError) as err:
            if applied_maybe:
                raise SimulatorError(SimulatorError.RESPONSE_TIMEOUT, f"no answer from game server: {err}") from err
            raise SimulatorError(SimulatorError.CONNECTION_LOST, f"game server stopped answering: {err}") from err
        if r.status_code == 409:
            body = r.json()
            raise SimulatorError(body.get("code", SimulatorError.INVALID_STATE), body.get("message", ""))
        if r.status_code >= 400:
            raise ValueError(f"game server error {r.status_code}: {r.text[:200]}")
        result = r.json()["result"]
        if isinstance(result, dict) and "display_state" in result:
            result["server_reachable"] = True
            _last_snapshot[self.sim_id] = result
        return result

    # ---- reads -----------------------------------------------------------
    def peek(self) -> dict:
        try:
            return self._call("peek")
        except SimulatorError:
            return offline_snapshot(self.sim_id)

    def observe(self) -> dict:
        return self._call("observe")

    def find_evidence(self, idempotency_key: str) -> dict | None:
        return self._call("find_evidence", idempotency_key=idempotency_key)

    def key_count(self, idempotency_key: str) -> int:
        return self._call("key_count", idempotency_key=idempotency_key)

    def raw(self) -> dict:
        try:
            return self._call("raw")
        except SimulatorError:
            return {"key_counts": {}, "deploy_count": 0}

    # ---- actions ---------------------------------------------------------
    def perform(self, action: str, idempotency_key: str, params: dict | None = None) -> dict:
        # Once the request has left, a broken connection means "maybe applied".
        return self._call("perform", applied_maybe=True, action=action, idempotency_key=idempotency_key, params=params)

    def advance_time(self) -> dict:
        return self._call("advance_time")

    # ---- controls (demo / testing) ----------------------------------------
    def reset(self, seed: int | None = None) -> dict:
        return self._call("reset", seed=seed)

    def set_network(self, up: bool) -> dict:
        return self._call("set_network", up=up)

    def inject_popup(self, message: str = "Special offer! Buy the Mega Pack now") -> dict:
        return self._call("inject_popup", message=message)

    def force_low_loot(self, count: int = 2) -> dict:
        return self._call("force_low_loot", count=count)

    def force_mediocre_loot(self, count: int = 8) -> dict:
        return self._call("force_mediocre_loot", count=count)

    def delay_next_response(self) -> dict:
        return self._call("delay_next_response")

    def set_session_status(self, status: str) -> dict:
        return self._call("set_session_status", status=status)

    def apply_manual_event(self, event: str) -> dict:
        return self._call("apply_manual_event", event=event)

    def reject_next(self, action: str = "deploy_troops", reason: str = "Match expired - the base is no longer available") -> dict:
        return self._call("reject_next", action=action, reason=reason)

    def start_maintenance(self, refusals: int = 3) -> dict:
        return self._call("start_maintenance", refusals=refusals)

    def crash_app(self, after_next_action: bool = False) -> dict:
        return self._call("crash_app", after_next_action=after_next_action)

    def freeze_app(self) -> dict:
        return self._call("freeze_app")

    def fail_next_restarts(self, count: int = 1) -> dict:
        return self._call("fail_next_restarts", count=count)

    def restart_app(self) -> dict:
        return self._call("restart_app")


def server_status(base_url: str) -> dict:
    try:
        r = http().get(f"{base_url}/", timeout=1.5)
        return {"reachable": True, **r.json()}
    except Exception as err:
        return {"reachable": False, "error": str(err)}
