"""
RaidOS Game Server - the mock game running as its OWN program.

Run it in a separate terminal (from the backend/ folder):
    .\\.venv\\Scripts\\python -m uvicorn game_server.main:app --port 8100

Then start RaidOS with RAIDOS_GAME_SERVER_URL=http://127.0.0.1:8100 and the
live village is played over a real network connection. Closing this window,
pressing Ctrl+C or killing the process mid-battle is a REAL failure that
RaidOS has to recover from.

The server keeps its own SQLite file (game_server.db), like a real remote game.
"""
import os
from pathlib import Path

from app.database import db as database

BACKEND_DIR = Path(__file__).resolve().parents[1]
GAME_DB = os.getenv("RAIDOS_GAME_DB", f"sqlite:///{(BACKEND_DIR / 'game_server.db').as_posix()}")

# Only the simulator engine is used here; the RaidOS journal is never touched.
database.configure(simulator_url=GAME_DB)
from app import models  # noqa: E402
from game_server.server import create_app  # noqa: E402

models.SimulatorState.__table__.create(bind=database.sim_engine, checkfirst=True)
app = create_app()
