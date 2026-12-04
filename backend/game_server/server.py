"""Game server app factory (no side effects; main.py configures the database)."""
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from app.services.simulator import LocalSimulator, SimulatorError

# Methods RaidOS may call over the network (a small, explicit RPC surface).
ALLOWED = {
    "peek", "observe", "find_evidence", "perform", "advance_time", "key_count", "raw", "reset",
    "set_network", "inject_popup", "force_low_loot", "force_mediocre_loot", "delay_next_response",
    "set_session_status", "apply_manual_event", "reject_next", "start_maintenance",
    "crash_app", "freeze_app", "fail_next_restarts", "restart_app",
}


def create_app() -> FastAPI:
    app = FastAPI(title="RaidOS Game Server (mock game, separate process)")

    @app.get("/")
    def home():
        snap = LocalSimulator("main").peek()
        return {"server": "RaidOS mock game server", "state": snap["display_state"], "battle": snap["battle_id"]}

    @app.post("/rpc/{sim_id}/{method}")
    async def rpc(sim_id: str, method: str, request: Request):
        if method not in ALLOWED:
            return JSONResponse(status_code=404, content={"code": "UNKNOWN_METHOD", "message": method})
        kwargs = await request.json() if (await request.body()) else {}
        sim = LocalSimulator(sim_id, kwargs.pop("_seed", None))
        try:
            return {"result": getattr(sim, method)(**kwargs)}
        except SimulatorError as err:
            return JSONResponse(status_code=409, content={"code": err.code, "message": err.message})
        except (ValueError, TypeError) as err:
            return JSONResponse(status_code=400, content={"code": "BAD_REQUEST", "message": str(err)})

    return app
