"""
User settings (Settings page). Each option has a type and safe limits, is
stored in the `app_settings` table and applied to the live `settings` object,
so changes take effect immediately and survive restarts.
"""
from __future__ import annotations

import json

from sqlalchemy.orm import Session

from app.core.config import settings
from app.models import AppSetting

# key -> (kind, min, max, group, label, help)
ENGINE = {
    "step_delay_ms": ("int", 0, 5000, "Automation", "Step speed (ms)", "Pause between two steps. Lower = faster raids."),
    "max_recovery_attempts": ("int", 1, 10, "Recovery", "Safe retries per step", "How often a step proven NOT applied may be re-sent."),
    "max_verify_attempts": ("int", 1, 10, "Recovery", "Extra checks before pausing", "How often RaidOS looks again for evidence before asking you."),
    "max_reroutes_per_raid": ("int", 0, 20, "Recovery", "Plan B moves per raid", "Limit for alternative paths in one raid, so it never loops forever."),
    "max_maintenance_tries": ("int", 1, 20, "Recovery", "Maintenance retries", "Automatic retries (with growing waits) while the server is in maintenance."),
    "max_app_restarts": ("int", 1, 10, "Recovery", "Game app restarts", "Controlled restarts of a crashed or frozen game app before asking you."),
    "execution_timeout_min": ("int", 5, 1440, "Safety", "Run timeout (min)", "Pause any run that takes longer than this."),
    "max_searches_per_raid": ("int", 1, 50, "Safety", "Searches per raid", "Stop searching after this many bases in one raid."),
    "max_resource_spend": ("int", 0, 2_000_000, "Safety", "Max gold per upgrade", "Upper limit for simulated resource spending."),
    "max_raids": ("int", 1, 100, "Safety", "Max raids per workflow", "Hard limit for any workflow's repeat count."),
}
# UI-only preferences (stored, not used by the engine)
UI = {
    "sound": ("bool", None, None, "Experience", "Sound effects", "Coins, alarms and fanfares."),
    "animations": ("bool", None, None, "Experience", "Animations", "Clouds, explosions, confetti and transitions."),
    "show_drills": ("bool", None, None, "Experience", "Drill buttons in Live Arena", "Show buttons that cause failures on purpose to test recovery."),
}
UI_DEFAULTS = {"sound": True, "animations": True, "show_drills": True}


def _coerce(key: str, value):
    kind, lo, hi, *_ = {**ENGINE, **UI}[key]
    if kind == "bool":
        if not isinstance(value, bool):
            raise ValueError(f"{key} must be true or false")
        return value
    try:
        v = int(value)
    except (TypeError, ValueError):
        raise ValueError(f"{key} must be a whole number")
    if not lo <= v <= hi:
        raise ValueError(f"{key} must be between {lo} and {hi}")
    return v


def current(db: Session) -> dict:
    stored = {r.key: json.loads(r.value_json) for r in db.query(AppSetting).all()}
    values = {k: getattr(settings, k) for k in ENGINE}
    values.update({k: stored.get(k, UI_DEFAULTS[k]) for k in UI})
    spec = [{"key": k, "kind": s[0], "min": s[1], "max": s[2], "group": s[3], "label": s[4], "help": s[5]}
            for k, s in {**ENGINE, **UI}.items()]
    return {"values": values, "spec": spec}


def update(db: Session, changes: dict) -> dict:
    unknown = set(changes) - set(ENGINE) - set(UI)
    if unknown:
        raise ValueError(f"unknown setting(s): {', '.join(sorted(unknown))}")
    clean = {k: _coerce(k, v) for k, v in changes.items()}
    for k, v in clean.items():
        row = db.get(AppSetting, k) or AppSetting(key=k)
        row.value_json = json.dumps(v)
        db.add(row)
        if k in ENGINE:
            setattr(settings, k, v)
    db.commit()
    return current(db)


def apply_stored(db: Session) -> None:
    """Startup: re-apply engine options saved by the user."""
    for row in db.query(AppSetting).all():
        if row.key in ENGINE:
            try:
                setattr(settings, row.key, _coerce(row.key, json.loads(row.value_json)))
            except ValueError:
                pass
