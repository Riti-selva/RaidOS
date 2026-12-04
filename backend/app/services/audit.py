"""Audit trail: one row per operator action or automatic safety action."""
from __future__ import annotations

import json

from app.database import db as database
from app.models import AuditLog


def record(actor: str, action: str, target: str | None = None, outcome: str = "ok", **detail) -> None:
    """Write an audit row in its own short transaction (never breaks the caller)."""
    try:
        with database.session_scope() as db:
            db.add(AuditLog(actor=actor, action=action, target=target, outcome=outcome,
                            detail_json=json.dumps(detail, default=str)))
            db.commit()
    except Exception:  # auditing must never stop a recovery
        pass
