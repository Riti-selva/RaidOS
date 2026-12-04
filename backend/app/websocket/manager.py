"""
WebSocket connection manager.

Clients subscribe to `/ws/executions/{execution_id}` (or `/ws/executions/live`
to follow whichever execution is currently active). After every engine step
the runner calls `broadcast(execution_id)` and every subscriber receives a
fresh snapshot - no page refresh needed.
"""
from __future__ import annotations

import asyncio
import logging

from fastapi import WebSocket

from app.database import db as database
from app.models import WorkflowExecution
from app.services.serializers import execution_detail

log = logging.getLogger("raidos.ws")
LIVE = "live"


class ConnectionManager:
    def __init__(self) -> None:
        self.connections: dict[str, set[WebSocket]] = {}
        self.lock = asyncio.Lock()

    async def connect(self, key: str, ws: WebSocket) -> None:
        await ws.accept()
        async with self.lock:
            self.connections.setdefault(key, set()).add(ws)

    async def disconnect(self, key: str, ws: WebSocket) -> None:
        async with self.lock:
            self.connections.get(key, set()).discard(ws)

    def snapshot(self, execution_id: str) -> dict | None:
        with database.session_scope() as db:
            ex = db.get(WorkflowExecution, execution_id)
            if ex is None:
                return None
            return execution_detail(db, ex)

    async def broadcast(self, execution_id: str) -> None:
        targets = set(self.connections.get(execution_id, set()))
        live_targets = set(self.connections.get(LIVE, set()))
        if not targets and not live_targets:
            return
        payload = self.snapshot(execution_id)
        if payload is None:
            return
        message = {"type": "execution_update", "data": payload}
        if not payload["execution"]["is_chaos"]:
            targets |= live_targets
        dead = []
        for ws in targets:
            try:
                await ws.send_json(message)
            except Exception:  # client went away
                dead.append(ws)
        for ws in dead:
            for key in list(self.connections):
                self.connections[key].discard(ws)


manager = ConnectionManager()
