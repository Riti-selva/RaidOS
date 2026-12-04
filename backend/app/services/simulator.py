"""
Mock Raid Simulator - our own pretend "game server".

IMPORTANT: this is a self-contained simulator. RaidOS never talks to a real
game, account or server.

Design notes
------------
* The simulator is treated as an EXTERNAL system. It stores its state in its
  own row (`simulator_states`) and commits every change immediately, in its own
  database session. That means if RaidOS crashes right after an action, the
  simulator still remembers that the action happened - exactly like a real
  remote server would. This is what makes crash recovery interesting.
* Every action carries an idempotency key. The simulator records the key in its
  event log. It does NOT deduplicate (a real game would not either) - so RaidOS
  must never send a completed action twice. The recorded key is the *evidence*
  RaidOS uses to prove whether an action happened.
* All randomness is seeded, so every run (and every chaos test) is repeatable.
"""
from __future__ import annotations

import json
import random
from datetime import datetime, timezone

from app.core.config import settings
from app.core.enums import SessionStatus, SimState
from app.database import db as database
from app.models import SimulatorState, utcnow

MAX_EVENTS_KEPT = 200
BATTLE_PROGRESS_PER_TICK = 10  # 10 ticks (~7 s) per battle: enough time to inject a failure by hand


class SimulatorError(Exception):
    """Raised when the simulator refuses or cannot answer an action."""

    # Error codes
    CONNECTION_LOST = "CONNECTION_LOST"      # network is down, action NOT applied
    POPUP_BLOCKING = "POPUP_BLOCKING"        # popup on screen, action NOT applied
    INVALID_STATE = "INVALID_STATE"          # wrong screen, action NOT applied
    SESSION_UNKNOWN = "SESSION_UNKNOWN"      # server cannot confirm anything
    RESPONSE_TIMEOUT = "RESPONSE_TIMEOUT"    # action WAS applied but answer lost
    MAINTENANCE = "MAINTENANCE"              # server in maintenance, action NOT applied
    APP_CRASHED = "APP_CRASHED"              # the game app is not running (or crashed while answering)
    APP_FROZEN = "APP_FROZEN"                # the game app ignores input, action NOT applied

    def __init__(self, code: str, message: str):
        super().__init__(f"{code}: {message}")
        self.code = code
        self.message = message


def _default_state(sim_id: str, seed: int) -> dict:
    return {
        "sim_id": sim_id,
        "seed": seed,
        "state": SimState.ARMY_READY.value,  # village starts with a trained army
        "network_up": True,
        "reconnecting": False,
        "unknown_session": False,
        "session_status": SessionStatus.NONE.value,
        "battle_id": None,
        "battle_progress": 0,
        "battle_result": None,
        "army_ready": True,
        "loot": None,
        "search_counter": 0,
        "battle_counter": 0,
        "resources": {"gold": 2_000_000, "elixir": 2_000_000, "dark_elixir": 50_000, "gems": 500},
        "popup": None,
        "prev_state": None,
        "forced_low_loot": 0,
        "forced_mediocre_loot": 0,
        "reject_next": None,
        "app": "RUNNING",             # game app on the device: RUNNING | CRASHED | FROZEN
        "crash_after_next": False,    # chaos: the app crashes right after applying the next action
        "restart_fails_left": 0,      # chaos: the next N controlled restarts fail
        "app_restarts": 0,
        "maintenance_left": 0,        # chaos: refuse this many actions (server maintenance)          # chaos: reject the next <action> without applying it
        "delay_next_response": False,
        "pending_observations": 0,
        "event_seq": 0,
        "events": [],
        "applied_keys": {},   # idempotency key -> event dict (evidence store)
        "key_counts": {},     # idempotency key -> how many times applied
        "deploy_count": 0,
        "collected_battles": [],
    }


class LocalSimulator:
    """Load / mutate / save one simulator instance identified by `sim_id` (in-process)."""

    def __init__(self, sim_id: str = "main", seed: int | None = None):
        self.sim_id = sim_id
        self.seed = settings.simulator_seed if seed is None else seed

    # ------------------------------------------------------------ persistence
    def _load(self) -> dict:
        with database.sim_session_scope() as db:
            row = db.get(SimulatorState, self.sim_id)
            if row is None:
                data = _default_state(self.sim_id, self.seed)
                db.add(SimulatorState(id=self.sim_id, data_json=json.dumps(data)))
                db.commit()
                return data
            return json.loads(row.data_json)

    def _save(self, data: dict) -> None:
        with database.sim_session_scope() as db:
            row = db.get(SimulatorState, self.sim_id)
            if row is None:
                row = SimulatorState(id=self.sim_id, data_json="{}")
                db.add(row)
            row.data_json = json.dumps(data)
            row.updated_at = utcnow()
            db.commit()  # the game server commits immediately

    def reset(self, seed: int | None = None) -> dict:
        data = _default_state(self.sim_id, self.seed if seed is None else seed)
        self._save(data)
        return self.peek()

    # ------------------------------------------------------------ reading
    @staticmethod
    def _display_state(d: dict) -> str:
        if not d["network_up"]:
            return SimState.CONNECTION_LOST.value
        if d["reconnecting"]:
            return SimState.RECONNECTING.value
        if d["unknown_session"]:
            return SimState.SESSION_UNKNOWN.value
        if d.get("app", "RUNNING") == "CRASHED":
            return SimState.GAME_CRASHED.value
        if d.get("app", "RUNNING") == "FROZEN":
            return SimState.GAME_FROZEN.value
        if d["popup"]:
            return SimState.UNEXPECTED_POPUP.value
        if d.get("maintenance_left", 0) > 0:
            return SimState.SERVER_MAINTENANCE.value
        return d["state"]

    def _snapshot(self, d: dict) -> dict:
        return {
            "sim_id": d["sim_id"],
            "state": d["state"],
            "display_state": self._display_state(d),
            "network_up": d["network_up"],
            "session_status": (SessionStatus.UNKNOWN.value if d["unknown_session"] else d["session_status"]),
            "battle_id": d["battle_id"],
            "battle_progress": d["battle_progress"],
            "battle_result": d["battle_result"],
            "army_ready": d["army_ready"],
            "loot": d["loot"],
            "resources": d["resources"],
            "popup": d["popup"],
            "search_counter": d["search_counter"],
            "battle_counter": d["battle_counter"],
            "deploy_count": d["deploy_count"],
            "response_pending": d["pending_observations"] > 0,
            "maintenance": d.get("maintenance_left", 0) > 0,
            "app": d.get("app", "RUNNING"),
            "app_restarts": d.get("app_restarts", 0),
            "forced_low_loot": d["forced_low_loot"] + d.get("forced_mediocre_loot", 0),
            "reject_next": (d.get("reject_next") or {}).get("action"),
            "delay_next_response": d["delay_next_response"],
            "recent_events": d["events"][-15:],
        }

    def peek(self) -> dict:
        """Control-plane read used by the UI. Works even when 'offline'."""
        return self._snapshot(self._load())

    def observe(self) -> dict:
        """What RaidOS can observe over the network. Fails when offline."""
        d = self._load()
        if not d["network_up"]:
            raise SimulatorError(SimulatorError.CONNECTION_LOST, "network is down")
        if d.get("app", "RUNNING") == "CRASHED":
            raise SimulatorError(SimulatorError.APP_CRASHED, "the game app is not running")
        snap = self._snapshot(d)
        changed = False
        if d["reconnecting"]:
            d["reconnecting"] = False  # the first observation completes the reconnect
            changed = True
        if d["pending_observations"] > 0:
            # A delayed response is still "in flight" for this observation.
            d["pending_observations"] -= 1
            changed = True
        if changed:
            self._save(d)
        return snap

    def find_evidence(self, idempotency_key: str) -> dict | None:
        """Return the event recorded for this key, or None if never applied."""
        d = self._load()
        if not d["network_up"]:
            raise SimulatorError(SimulatorError.CONNECTION_LOST, "network is down")
        if d["unknown_session"]:
            raise SimulatorError(SimulatorError.SESSION_UNKNOWN, "server cannot confirm history")
        return d["applied_keys"].get(idempotency_key)

    def key_count(self, idempotency_key: str) -> int:
        return self._load()["key_counts"].get(idempotency_key, 0)

    def raw(self) -> dict:
        """Full internal state (used by tests and chaos reports)."""
        return self._load()

    # ------------------------------------------------------------ helpers
    def _record(self, d: dict, action: str, key: str | None, result: dict) -> dict:
        d["event_seq"] += 1
        event = {
            "event_id": f"{d['sim_id']}-evt-{d['event_seq']:05d}",
            "seq": d["event_seq"],
            "ts": datetime.now(timezone.utc).isoformat(),
            "action": action,
            "key": key,
            "state_after": d["state"],
            "result": result,
        }
        d["events"].append(event)
        d["events"] = d["events"][-MAX_EVENTS_KEPT:]
        if key:
            d["applied_keys"][key] = event
            d["key_counts"][key] = d["key_counts"].get(key, 0) + 1
        return event

    def _new_loot(self, d: dict) -> dict:
        d["search_counter"] += 1
        rng = random.Random(f"{d['seed']}:loot:{d['search_counter']}")
        if d["forced_low_loot"] > 0:
            d["forced_low_loot"] -= 1
            gold, elixir = rng.randint(80_000, 200_000), rng.randint(80_000, 200_000)
        elif d.get("forced_mediocre_loot", 0) > 0:
            # "dry spell": decent but below the 800K target (690K - 780K total)
            d["forced_mediocre_loot"] -= 1
            gold = rng.randint(345_000, 390_000)
            elixir = rng.randint(345_000, 390_000)
        else:
            gold, elixir = rng.randint(200_000, 750_000), rng.randint(200_000, 750_000)
        dark = rng.randint(1_000, 8_000)
        return {"gold": gold, "elixir": elixir, "dark_elixir": dark, "total": gold + elixir,
                "base_id": f"base-{d['search_counter']:04d}"}

    def _finish_battle(self, d: dict) -> None:
        rng = random.Random(f"{d['seed']}:battle:{d['battle_counter']}")
        destruction = rng.randint(40, 100)
        stars = 3 if destruction == 100 else 2 if destruction >= 75 else 1 if destruction >= 50 else 0
        loot = d["loot"] or {"gold": 0, "elixir": 0, "dark_elixir": 0}
        factor = destruction / 100
        d["battle_result"] = {
            "battle_id": d["battle_id"],
            "stars": stars,
            "destruction": destruction,
            "victory": stars > 0,
            "loot_gained": {
                "gold": int(loot["gold"] * factor),
                "elixir": int(loot["elixir"] * factor),
                "dark_elixir": int(loot["dark_elixir"] * factor),
            },
        }
        d["battle_progress"] = 100
        d["state"] = SimState.BATTLE_ENDED.value
        d["session_status"] = SessionStatus.ENDED.value
        self._record(d, "battle_ended", None, d["battle_result"])

    # ------------------------------------------------------------ actions
    ACTION_PRECONDITIONS = {
        "train_army": {SimState.HOME.value, SimState.ARMY_READY.value},
        "search_match": {SimState.ARMY_READY.value, SimState.MATCH_FOUND.value},
        "deploy_troops": {SimState.MATCH_FOUND.value},
        "collect_results": {SimState.BATTLE_ENDED.value},
        "return_home": {SimState.RESULTS.value},
        "manage_resources": {SimState.HOME.value, SimState.ARMY_READY.value},
        # Saga compensations (used by automatic rollback)
        "refund_resources": {s.value for s in SimState},
        "leave_match": {SimState.MATCH_FOUND.value},
    }

    def perform(self, action: str, idempotency_key: str, params: dict | None = None) -> dict:
        """Apply a player action. Returns {'event': ..., 'snapshot': ...}."""
        params = params or {}
        d = self._load()

        if not d["network_up"]:
            raise SimulatorError(SimulatorError.CONNECTION_LOST, "network is down - action not sent")
        if d["unknown_session"]:
            raise SimulatorError(SimulatorError.SESSION_UNKNOWN, "server cannot confirm session")
        if d.get("maintenance_left", 0) > 0 and action != "dismiss_popup":
            # Server maintenance: the request is refused, NOTHING is applied.
            d["maintenance_left"] -= 1
            self._record(d, "maintenance_refused", None, {"action": action, "left": d["maintenance_left"]})
            self._save(d)
            raise SimulatorError(SimulatorError.MAINTENANCE, "server is under maintenance, try again later")
        if d.get("app", "RUNNING") == "CRASHED":
            raise SimulatorError(SimulatorError.APP_CRASHED, "the game app is not running - action not sent")
        if d.get("app", "RUNNING") == "FROZEN":
            raise SimulatorError(SimulatorError.APP_FROZEN, "the game app is frozen and ignores input")
        if action == "dismiss_popup":
            return self._dismiss_popup(d, idempotency_key)
        if d["popup"]:
            raise SimulatorError(SimulatorError.POPUP_BLOCKING, f"popup on screen: {d['popup']}")

        reject = d.get("reject_next")
        if reject and reject.get("action") == action:
            # Chaos: the server refuses the action and NOTHING is applied
            # (e.g. the match expired). The base is gone, back to army-ready.
            d["reject_next"] = None
            if action == "deploy_troops":
                d["state"] = SimState.ARMY_READY.value
                d["loot"] = None
            self._record(d, "action_rejected", None, {"action": action, "reason": reject["reason"]})
            self._save(d)
            raise SimulatorError(SimulatorError.INVALID_STATE, reject["reason"])

        allowed = self.ACTION_PRECONDITIONS.get(action)
        if allowed is None:
            raise SimulatorError(SimulatorError.INVALID_STATE, f"unknown action '{action}'")
        if d["state"] not in allowed:
            raise SimulatorError(
                SimulatorError.INVALID_STATE, f"'{action}' not allowed in state {d['state']}"
            )

        result: dict = {}
        if action == "train_army":
            d["army_ready"] = True
            d["resources"]["elixir"] = max(0, d["resources"]["elixir"] - 50_000)
            d["state"] = SimState.ARMY_READY.value
            result = {"army_ready": True}
        elif action == "search_match":
            if not d["army_ready"]:
                raise SimulatorError(SimulatorError.INVALID_STATE, "army is not ready")
            d["resources"]["gold"] = max(0, d["resources"]["gold"] - 1_000)
            d["loot"] = self._new_loot(d)
            d["state"] = SimState.MATCH_FOUND.value
            result = {"loot": d["loot"]}
        elif action == "deploy_troops":
            d["battle_counter"] += 1
            d["deploy_count"] += 1
            d["battle_id"] = f"battle-{d['battle_counter']:04d}"
            d["battle_progress"] = 0
            d["battle_result"] = None
            d["army_ready"] = False
            d["session_status"] = SessionStatus.ACTIVE.value
            d["state"] = SimState.BATTLE_ACTIVE.value
            result = {"battle_id": d["battle_id"], "strategy": params.get("strategy", "balanced")}
        elif action == "collect_results":
            res = d["battle_result"] or {}
            gained = res.get("loot_gained", {})
            for k, v in gained.items():
                d["resources"][k] = d["resources"].get(k, 0) + v
            d["collected_battles"].append(d["battle_id"])
            d["state"] = SimState.RESULTS.value
            result = {"battle_id": d["battle_id"], "credited": gained}
        elif action == "return_home":
            d["state"] = SimState.HOME.value
            d["session_status"] = SessionStatus.NONE.value
            d["battle_id"] = None
            d["battle_progress"] = 0
            d["loot"] = None
            result = {"home": True}
        elif action == "manage_resources":
            spend = int(params.get("spend_gold", 0))
            spend = max(0, min(spend, settings.max_resource_spend, d["resources"]["gold"]))
            d["resources"]["gold"] -= spend
            gems = int(params.get("spend_gems", 0))
            gems = max(0, min(gems, d["resources"]["gems"]))
            d["resources"]["gems"] -= gems
            result = {"spent_gold": spend, "spent_gems": gems, "upgrade": params.get("upgrade", "storage")}

        elif action == "refund_resources":   # compensation for manage_resources
            d["resources"]["gold"] += max(0, int(params.get("spent_gold", 0)))
            d["resources"]["gems"] += max(0, int(params.get("spent_gems", 0)))
            result = {"refunded_gold": int(params.get("spent_gold", 0)), "refunded_gems": int(params.get("spent_gems", 0))}
        elif action == "leave_match":        # compensation for search_match (no attack made)
            d["state"] = SimState.ARMY_READY.value
            d["loot"] = None
            result = {"left_match": True}

        event = self._record(d, action, idempotency_key, result)

        if d.get("crash_after_next"):
            # Chaos: the action IS applied, then the game app crashes before answering.
            d["crash_after_next"] = False
            d["app"] = "CRASHED"
            self._record(d, "app_crashed", None, {"after": action})
            self._save(d)
            raise SimulatorError(SimulatorError.APP_CRASHED, f"the game app crashed right after '{action}'")

        if d["delay_next_response"]:
            # Chaos: the action IS applied, but the answer never arrives in time.
            d["delay_next_response"] = False
            d["pending_observations"] = 2  # answer arrives after two observations
            self._save(d)
            raise SimulatorError(SimulatorError.RESPONSE_TIMEOUT, f"no response for '{action}' in time")

        self._save(d)
        return {"event": event, "snapshot": self._snapshot(d)}

    def _dismiss_popup(self, d: dict, key: str) -> dict:
        if not d["popup"]:
            return {"event": None, "snapshot": self._snapshot(d)}
        message = d["popup"]
        d["popup"] = None
        event = self._record(d, "dismiss_popup", key, {"dismissed": message})
        self._save(d)
        return {"event": event, "snapshot": self._snapshot(d)}

    # ------------------------------------------------------------ game clock
    def advance_time(self) -> dict:
        """Time passes on the server: an active battle makes progress."""
        d = self._load()
        if not d["network_up"]:
            raise SimulatorError(SimulatorError.CONNECTION_LOST, "network is down")
        if d["unknown_session"]:
            raise SimulatorError(SimulatorError.SESSION_UNKNOWN, "server cannot confirm session")
        if d["state"] == SimState.BATTLE_ACTIVE.value and not d["popup"]:
            d["battle_progress"] = min(100, d["battle_progress"] + BATTLE_PROGRESS_PER_TICK)
            if d["battle_progress"] >= 100:
                self._finish_battle(d)
            self._save(d)
        return self._snapshot(d)

    # ------------------------------------------------------------ chaos / manual controls
    def set_network(self, up: bool) -> dict:
        d = self._load()
        if up and not d["network_up"]:
            d["reconnecting"] = True
        d["network_up"] = up
        self._record(d, "network_up" if up else "network_down", None, {})
        self._save(d)
        return self._snapshot(d)

    def inject_popup(self, message: str = "Special offer! Buy the Mega Pack now") -> dict:
        d = self._load()
        d["popup"] = message
        self._record(d, "popup_shown", None, {"message": message})
        self._save(d)
        return self._snapshot(d)

    def reject_next(self, action: str = "deploy_troops", reason: str = "Match expired - the base is no longer available") -> dict:
        d = self._load()
        d["reject_next"] = {"action": action, "reason": reason}
        self._save(d)
        return self._snapshot(d)

    # ---- game app (client) failures ---------------------------------------
    def crash_app(self, after_next_action: bool = False) -> dict:
        d = self._load()
        if after_next_action:
            d["crash_after_next"] = True
        else:
            d["app"] = "CRASHED"
            self._record(d, "app_crashed", None, {})
        self._save(d)
        return self._snapshot(d)

    def freeze_app(self) -> dict:
        d = self._load()
        d["app"] = "FROZEN"
        self._record(d, "app_frozen", None, {})
        self._save(d)
        return self._snapshot(d)

    def fail_next_restarts(self, count: int = 1) -> dict:
        d = self._load()
        d["restart_fails_left"] = max(0, count)
        self._save(d)
        return self._snapshot(d)

    def restart_app(self) -> dict:
        """
        Controlled restart of the game app. The battle lives on the SERVER, so an
        active battle keeps going; a found base (not yet attacked) is lost.
        """
        d = self._load()
        if not d["network_up"]:
            raise SimulatorError(SimulatorError.CONNECTION_LOST, "network is down")
        if d.get("restart_fails_left", 0) > 0:
            d["restart_fails_left"] -= 1
            d["app"] = "CRASHED"
            self._record(d, "app_restart_failed", None, {})
            self._save(d)
            raise SimulatorError(SimulatorError.APP_CRASHED, "the game app failed to start")
        d["app"] = "RUNNING"
        d["app_restarts"] = d.get("app_restarts", 0) + 1
        if d["state"] == SimState.MATCH_FOUND.value:
            d["state"] = SimState.ARMY_READY.value
            d["loot"] = None
        self._record(d, "app_restarted", None, {"state": d["state"], "battle_id": d["battle_id"]})
        self._save(d)
        return self._snapshot(d)

    def start_maintenance(self, refusals: int = 3) -> dict:
        d = self._load()
        d["maintenance_left"] = max(0, refusals)
        self._record(d, "maintenance_started", None, {"refusals": refusals})
        self._save(d)
        return self._snapshot(d)

    def force_mediocre_loot(self, count: int = 8) -> dict:
        d = self._load()
        d["forced_mediocre_loot"] = max(0, count)
        self._save(d)
        return self._snapshot(d)

    def force_low_loot(self, count: int = 2) -> dict:
        d = self._load()
        d["forced_low_loot"] = max(0, count)
        self._save(d)
        return self._snapshot(d)

    def delay_next_response(self) -> dict:
        d = self._load()
        d["delay_next_response"] = True
        self._save(d)
        return self._snapshot(d)

    def set_session_status(self, status: str) -> dict:
        """What the server will report about the battle on reconnect."""
        d = self._load()
        status = status.upper()
        if status == SessionStatus.UNKNOWN.value:
            d["unknown_session"] = True
        elif status == SessionStatus.ENDED.value:
            d["unknown_session"] = False
            if d["state"] == SimState.BATTLE_ACTIVE.value:
                self._finish_battle(d)  # the battle finished while we were away
        elif status == SessionStatus.ACTIVE.value:
            d["unknown_session"] = False
        else:
            raise ValueError(f"invalid session status '{status}'")
        self._record(d, "session_status_set", None, {"status": status})
        self._save(d)
        return self._snapshot(d)

    def apply_manual_event(self, event: str) -> dict:
        """Manual testing triggers from the simulator panel."""
        handlers = {
            "network_down": lambda: self.set_network(False),
            "network_up": lambda: self.set_network(True),
            "popup": self.inject_popup,
            "low_loot": lambda: self.force_low_loot(2),
            "reject_deploy": lambda: self.reject_next("deploy_troops"),
            "dry_spell": lambda: self.force_mediocre_loot(8),
            "maintenance": lambda: self.start_maintenance(3),
            "crash_app": lambda: self.crash_app(False),
            "crash_after_next": lambda: self.crash_app(True),
            "freeze_app": self.freeze_app,
            "delay_response": self.delay_next_response,
            "advance_time": self.advance_time,
        }
        if event not in handlers:
            raise ValueError(f"unknown simulator event '{event}'")
        return handlers[event]()


def Simulator(sim_id: str = "main", seed: int | None = None):  # noqa: N802 - keeps old call sites working
    """
    Factory for "the game". The live village ("main") is served by a separate
    game-server process over a real network connection when
    RAIDOS_GAME_SERVER_URL is set; otherwise (and always for private chaos
    replays) the in-process simulator is used.
    """
    if sim_id == "main" and settings.game_server_url:
        from app.services.remote_game import RemoteSimulator
        return RemoteSimulator(sim_id, settings.game_server_url)
    return LocalSimulator(sim_id, seed)
