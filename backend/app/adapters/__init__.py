"""
Game adapters: the seam between RaidOS and "the game".

RaidOS only needs five capabilities from a game. Today they are provided by our
own mock simulator (`SimulatorAdapter`). A future adapter could provide the same
five capabilities for a real, *permitted* environment, for example an Android
emulator running a game you own the rights to automate:

    observe()        -> screenshot + OpenCV template matching to detect the screen,
                        PaddleOCR to read loot numbers and battle IDs
    perform(action)  -> ADB taps / swipes at detected coordinates
    find_evidence()  -> compare before/after observations (e.g. troop count dropped
                        and a battle timer appeared => "deploy" really happened)
    session_status() -> read the battle / home / reconnect screens
    advance_time()   -> real time simply passes

The recovery engine, journal, Plan B and Session Continuity Manager stay exactly
the same - that is the point of the adapter boundary.

IMPORTANT: RaidOS must never be pointed at games, accounts or servers whose
terms forbid automation (Clash of Clans included). The prototype ships with the
simulator adapter only.
"""
from typing import Protocol

from app.services.simulator import LocalSimulator


class GameAdapter(Protocol):
    """What the engine needs from any game environment."""

    def observe(self) -> dict: ...
    def perform(self, action: str, idempotency_key: str, params: dict | None = None) -> dict: ...
    def find_evidence(self, idempotency_key: str) -> dict | None: ...
    def advance_time(self) -> dict: ...


class SimulatorAdapter(LocalSimulator):
    """The only adapter in the prototype: our deterministic mock game server."""


def adapters_info() -> list[dict]:
    from app.core.config import settings
    remote = bool(settings.game_server_url)
    return [
        {"key": "simulator", "name": "In-process simulator", "status": "standby" if remote else "active",
         "detail": "Deterministic, seeded game server inside the backend. Always used for Scenario Lab replays."},
        {"key": "network", "name": "Real network game server", "status": "active" if remote else "available",
         "detail": (f"Live village served by a separate process at {settings.game_server_url}. Real disconnects, real crashes."
                    if remote else "Start the game server as its own program to get real network failures (see README).")},
        {"key": "vision", "name": "Vision adapter (OpenCV + OCR)", "status": "planned",
         "detail": "Reads an emulator screen for a game you are allowed to automate. Same five calls, no engine changes."},
    ]
