"""
RaidOS FastAPI application.

Run from the backend/ folder:
    uvicorn app.main:app --reload --port 8000
"""
import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import select

from app.api import autopilot, chaos, companion, dashboard, executions, sessions, simulator, system, workflows
from app.core.config import settings
from app.core.enums import ExecutionStatus
from app.database import db as database
from app.models import WorkflowExecution
from app.services import execution_engine
from app.services.chaos_engine import ensure_chaos_workflow
from app.services import failsafe
from app.services.runner import autopilot_loop, runner, watchdog_loop
from app.services.simulator import SimulatorError
from app.services.workflow_engine import ensure_sample_workflow
from app.websocket.manager import LIVE, manager

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
log = logging.getLogger("raidos")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    database.init_db()
    with database.session_scope() as db:
        from app.services.settings_store import apply_stored
        apply_stored(db)  # user's saved options
        ensure_sample_workflow(db)
        ensure_chaos_workflow(db)
        # Crash recovery: anything that was running when the process died is
        # reconciled against the simulator before it is allowed to continue.
        resumed = execution_engine.startup_recovery(db)
        from app.services import audit
        audit.record("system", "startup_recovery", None, resumed=list(resumed))
        waiting = db.scalars(select(WorkflowExecution.id).where(
            WorkflowExecution.status == ExecutionStatus.WAITING_RECONNECT.value)).all()
    for ex_id in list(resumed) + list(waiting):
        runner.ensure_running(ex_id)
    if resumed:
        log.info("Startup recovery resumed executions: %s", resumed)
    # Failsafe: check the journal file and take a fresh backup before anything runs.
    failsafe.integrity_check()
    try:
        failsafe.make_backup("startup")
    except Exception:
        log.exception("startup backup failed")
    scheduler = asyncio.create_task(autopilot_loop())
    watchdog = asyncio.create_task(watchdog_loop())
    yield
    scheduler.cancel()
    watchdog.cancel()
    runner.stop_all()


app = FastAPI(
    title="RaidOS - Verified-State Self-Healing Automation Engine",
    description="Simulator-based prototype. Never automates a real game.",
    version="1.0.0",
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware, allow_origins=settings.cors_origins, allow_methods=["*"], allow_headers=["*"],
)


# ---- audit trail: every state-changing API call is recorded ----------------
_ID_LIKE = __import__("re").compile(r"^(exec|sess|comp|step|chaos)-[0-9a-f]+$|^\d+$")
_VERBS = {"POST": "create", "PUT": "update", "PATCH": "update", "DELETE": "delete"}


@app.middleware("http")
async def audit_middleware(request: Request, call_next):
    response = await call_next(request)
    path = request.url.path
    if request.method in _VERBS and path.startswith("/api/"):
        parts = [p for p in path[5:].split("/") if p]
        params = {str(v) for v in (request.scope.get("path_params") or {}).values()}   # set by the matched route
        is_id = (lambda p: p in params) if params else (lambda p: bool(_ID_LIKE.match(p)))
        ids = [p for p in parts if is_id(p)]
        words = [p for p in parts if not is_id(p)]
        action = ".".join(words) if (len(words) > 1 and words[-1] not in ("sessions", "schedules")) else ".".join(words + [_VERBS[request.method]])
        if request.method == "DELETE":
            action = ".".join(words + ["delete"])
        from app.services import audit
        audit.record("operator", action, ids[0] if ids else None,
                     "ok" if response.status_code < 400 else "rejected",
                     status=response.status_code, query=str(request.url.query) or None)
    return response


@app.exception_handler(ValueError)
async def value_error_handler(_request: Request, exc: ValueError):
    # Domain validation errors (bad workflow graph, limits...) -> 400 with a clear message.
    return JSONResponse(status_code=400, content={"detail": str(exc)})


@app.exception_handler(SimulatorError)
async def game_unreachable_handler(_request: Request, exc: SimulatorError):
    # The game (local or a separate server) refused or could not be reached.
    return JSONResponse(status_code=503, content={"detail": f"Game server: {exc.message}", "code": exc.code})


@app.exception_handler(Exception)
async def unhandled_error_handler(_request: Request, exc: Exception):
    log.exception("Unhandled error")
    return JSONResponse(status_code=500, content={"detail": "Internal server error"})


for r in (workflows.router, executions.router, sessions.router, simulator.router, chaos.router, dashboard.router,
          autopilot.router, system.router, companion.router):
    app.include_router(r)


@app.get("/api/health")
def health():
    return {"status": "ok", "mode": "simulator-prototype"}


@app.websocket("/ws/executions/{execution_id}")
async def execution_ws(ws: WebSocket, execution_id: str):
    """Live updates. Use 'live' to follow whichever execution is active."""
    await manager.connect(execution_id, ws)
    try:
        if execution_id != LIVE:
            snap = manager.snapshot(execution_id)
            if snap:
                await ws.send_json({"type": "execution_update", "data": snap})
        while True:
            await ws.receive_text()  # keep-alive pings from the client
    except WebSocketDisconnect:
        pass
    finally:
        await manager.disconnect(execution_id, ws)
