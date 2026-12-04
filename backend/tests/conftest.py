"""
Shared test fixtures.

Every test gets brand-new temporary SQLite databases (RaidOS + simulator), so
tests never affect each other or your demo data.
"""
import os
import sys

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.core.config import settings  # noqa: E402
from app.database import db as database  # noqa: E402
from app.services import workflow_engine  # noqa: E402
from app.services.simulator import Simulator  # noqa: E402

settings.step_delay_ms = 0


@pytest.fixture()
def db(tmp_path):
    database.configure(f"sqlite:///{(tmp_path / 'raidos.db').as_posix()}",
                       f"sqlite:///{(tmp_path / 'sim.db').as_posix()}")
    database.init_db()
    Simulator("main").reset()
    with database.session_scope() as session:
        yield session


@pytest.fixture()
def workflow(db):
    """A 3-raid copy of the sample workflow (fast to run)."""
    return workflow_engine.create_workflow(db, "Test Routine", "", workflow_engine.sample_graph(3))


@pytest.fixture()
def sim():
    return Simulator("main")
