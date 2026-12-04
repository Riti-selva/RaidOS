"""
Database setup: SQLAlchemy engine + session factory.

SQLite is configured with:
  * WAL mode (journal_mode=WAL) -> readers never block the writer and a crash
    in the middle of a write cannot corrupt the file.
  * synchronous=FULL -> every committed transaction is flushed to disk, so a
    journal entry that was committed survives a process crash.
"""
from contextlib import contextmanager

from sqlalchemy import create_engine, event
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import settings


class Base(DeclarativeBase):
    pass


engine = None
SessionLocal: sessionmaker | None = None
# The mock game server keeps its state in a SEPARATE database file, because it
# represents an external system: its commits are independent of RaidOS's own
# journal transactions (exactly like a real remote server).
sim_engine = None
SimSessionLocal: sessionmaker | None = None


def _set_sqlite_pragmas(dbapi_connection, _record):
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA journal_mode=WAL")
    cursor.execute("PRAGMA synchronous=FULL")
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.execute("PRAGMA busy_timeout=5000")
    cursor.close()


def _make_engine(url: str):
    eng = create_engine(url, connect_args={"check_same_thread": False})
    event.listen(eng, "connect", _set_sqlite_pragmas)
    return eng


def configure(database_url: str | None = None, simulator_url: str | None = None) -> None:
    """(Re)create the engines. Tests call this with temporary databases."""
    global engine, SessionLocal, sim_engine, SimSessionLocal
    if engine is not None:
        engine.dispose()
    if sim_engine is not None:
        sim_engine.dispose()
    engine = _make_engine(database_url or settings.database_url)
    SessionLocal = sessionmaker(bind=engine, expire_on_commit=False)
    sim_engine = _make_engine(simulator_url or settings.simulator_database_url)
    SimSessionLocal = sessionmaker(bind=sim_engine, expire_on_commit=False)


def init_db() -> None:
    # Import models so they register with Base before create_all.
    from app import models  # noqa: F401

    Base.metadata.create_all(bind=engine)
    models.SimulatorState.__table__.create(bind=sim_engine, checkfirst=True)
    _add_missing_columns()


def _add_missing_columns() -> None:
    """Tiny migration: add columns that newer versions introduced to older databases."""
    from sqlalchemy import inspect, text
    insp = inspect(engine)
    with engine.begin() as conn:
        for table in Base.metadata.sorted_tables:
            if not insp.has_table(table.name):
                continue
            have = {c["name"] for c in insp.get_columns(table.name)}
            for col in table.columns:
                if col.name in have:
                    continue
                ddl_type = col.type.compile(dialect=engine.dialect)
                default = col.default.arg if col.default is not None and not callable(col.default.arg) else None
                sql = f'ALTER TABLE {table.name} ADD COLUMN "{col.name}" {ddl_type}'
                if default is not None:
                    sql += f" DEFAULT {int(default) if isinstance(default, bool) else repr(default)}"
                conn.execute(text(sql))


@contextmanager
def sim_session_scope():
    db: Session = SimSessionLocal()
    try:
        yield db
    finally:
        db.close()


def get_db():
    """FastAPI dependency: one session per request."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


@contextmanager
def session_scope():
    """Use in background code: `with session_scope() as db: ...`"""
    db: Session = SessionLocal()
    try:
        yield db
    finally:
        db.close()


configure()
