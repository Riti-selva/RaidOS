"""
Application settings.

All values come from environment variables (or a `.env` file) so that
nothing is hardcoded. Defaults are safe values for a local demo.
"""
import os
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import load_dotenv

# backend/ folder (this file lives in backend/app/core/config.py)
BACKEND_DIR = Path(__file__).resolve().parents[2]

# Load .env from the repo root first, then backend/.env (backend wins).
load_dotenv(BACKEND_DIR.parent / ".env")
load_dotenv(BACKEND_DIR / ".env", override=True)


def _int(name: str, default: int) -> int:
    try:
        return int(os.getenv(name, default))
    except ValueError:
        return default


@dataclass
class Settings:
    # Where the SQLite database file lives.
    database_url: str = field(
        default_factory=lambda: os.getenv(
            "RAIDOS_DATABASE_URL", f"sqlite:///{(BACKEND_DIR / 'raidos.db').as_posix()}"
        )
    )
    # The mock game server's own database (it is an "external" system).
    simulator_database_url: str = field(
        default_factory=lambda: os.getenv(
            "RAIDOS_SIMULATOR_DATABASE_URL", f"sqlite:///{(BACKEND_DIR / 'simulator.db').as_posix()}"
        )
    )
    # Real network mode: URL of the separate game-server process (empty = in-process simulator).
    game_server_url: str = field(default_factory=lambda: os.getenv("RAIDOS_GAME_SERVER_URL", "").rstrip("/"))
    # Delay between two workflow steps in the live runner (milliseconds).
    # Slow enough that a human can watch and inject failures during a demo.
    step_delay_ms: int = field(default_factory=lambda: _int("RAIDOS_STEP_DELAY_MS", 700))
    # Safety limits.
    max_raids: int = field(default_factory=lambda: _int("RAIDOS_MAX_RAIDS", 50))
    max_recovery_attempts: int = field(default_factory=lambda: _int("RAIDOS_MAX_RECOVERY_ATTEMPTS", 3))
    max_searches_per_raid: int = field(default_factory=lambda: _int("RAIDOS_MAX_SEARCHES_PER_RAID", 15))
    max_verify_attempts: int = field(default_factory=lambda: _int("RAIDOS_MAX_VERIFY_ATTEMPTS", 3))
    max_reroutes_per_raid: int = field(default_factory=lambda: _int("RAIDOS_MAX_REROUTES_PER_RAID", 5))
    max_maintenance_tries: int = field(default_factory=lambda: _int("RAIDOS_MAX_MAINTENANCE_TRIES", 8))
    max_app_restarts: int = field(default_factory=lambda: _int("RAIDOS_MAX_APP_RESTARTS", 3))
    execution_timeout_min: int = field(default_factory=lambda: _int("RAIDOS_EXECUTION_TIMEOUT_MIN", 120))
    lease_seconds: int = field(default_factory=lambda: _int("RAIDOS_LEASE_SECONDS", 15))
    # Simulated resources can never go above this (resource limit).
    max_resource_spend: int = field(default_factory=lambda: _int("RAIDOS_MAX_RESOURCE_SPEND", 500000))
    # Seed for the deterministic simulator.
    simulator_seed: int = field(default_factory=lambda: _int("RAIDOS_SIMULATOR_SEED", 42))
    cors_origins: list[str] = field(
        default_factory=lambda: os.getenv(
            "RAIDOS_CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
        ).split(",")
    )


settings = Settings()
