"""
Real Game Companion - RaidOS for a REAL game, without automating it.

The player plays their real game (e.g. Clash of Clans) by hand, as the game's
rules require. RaidOS keeps a timestamped journal of what the player reports
(army ready, base found, troops deployed, battle result...).

When something goes wrong in real life - Wi-Fi drops, the app closes, the
phone dies, the player is not sure what happened - RaidOS applies the same
reconciliation idea it uses in the simulator:

    journal (what you logged)  +  clock (time since deploy)  +  game facts
    (how long a battle lasts)  ->  a safe recommendation

The most important rule is the same as the engine's: never repeat an action
that may already have happened. If troops were deployed, RaidOS tells the
player NOT to attack again until the battle's outcome is known.
"""
from __future__ import annotations

from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import CompanionEvent, CompanionSession, utcnow

STEPS = ["army_ready", "searching", "base_found", "deployed", "battle_result", "home"]
TROUBLE = ["disconnected", "app_closed", "unsure"]
OTHER = ["reconnected", "note"]
KINDS = STEPS + TROUBLE + OTHER

NEXT_STEP = {
    None: ("army_ready", "Train your army, then tap “Army ready”."),
    "home": ("army_ready", "Train your army, then tap “Army ready”."),
    "battle_result": ("home", "Go back to your village and tap “Back home”."),
    "army_ready": ("searching", "Start searching for a base."),
    "searching": ("base_found", "When a good base shows up, log it with its loot."),
    "base_found": ("deployed", "Attack: deploy your troops, then tap “Troops deployed”."),
    "deployed": ("battle_result", "When the battle ends, record stars, destruction and loot."),
}

LABELS = {
    "army_ready": "Army ready", "searching": "Searching", "base_found": "Base found", "deployed": "Troops deployed",
    "battle_result": "Battle result", "home": "Back home", "disconnected": "Connection lost",
    "app_closed": "Game app closed", "unsure": "Not sure what happened", "reconnected": "Reconnected", "note": "Note",
}


def validate(kind: str, data: dict) -> dict:
    if kind not in KINDS:
        raise ValueError(f"unknown event '{kind}'")
    data = dict(data or {})
    if kind == "battle_result":
        stars = int(data.get("stars", 0))
        destruction = int(data.get("destruction", 0))
        if not 0 <= stars <= 3:
            raise ValueError("stars must be 0-3")
        if not 0 <= destruction <= 100:
            raise ValueError("destruction must be 0-100")
        gold, elixir, dark = (max(0, int(data.get(k, 0) or 0)) for k in ("gold", "elixir", "dark_elixir"))
        return {"stars": stars, "destruction": destruction, "gold": gold, "elixir": elixir, "dark_elixir": dark}
    if kind == "base_found":
        return {"loot": max(0, int(data.get("loot", 0) or 0))}
    if kind == "note":
        return {"text": str(data.get("text", ""))[:300]}
    return {}


def events(db: Session, sid: str) -> list[CompanionEvent]:
    return db.scalars(select(CompanionEvent).where(CompanionEvent.session_id == sid)
                      .order_by(CompanionEvent.id)).all()


def state(sess: CompanionSession, evs: list[CompanionEvent], now: datetime | None = None) -> dict:
    """Where the player is in the raid loop, derived ONLY from the journal."""
    now = now or utcnow()
    phase, phase_at, deployed_at = None, None, None
    results = []
    for e in evs:
        if e.kind in STEPS:
            phase, phase_at = e.kind, e.created_at
            if e.kind == "deployed":
                deployed_at = e.created_at
            if e.kind == "battle_result":
                results.append(e.data)
                deployed_at = None
    battle_s = sess.battle_minutes * 60
    battle_left = None
    if phase == "deployed" and deployed_at is not None:
        battle_left = max(0, round(battle_s - (now - deployed_at).total_seconds()))
    nxt = NEXT_STEP.get(phase, NEXT_STEP[None])
    return {
        "phase": phase, "phase_label": LABELS.get(phase, "Not started"),
        "phase_at": phase_at.isoformat() + "Z" if phase_at else None,
        "raid": len(results) + (0 if phase in (None, "home", "battle_result") else 1) or 1,
        "raids_done": len(results),
        "next_step": nxt[0], "next_hint": nxt[1],
        "battle_seconds_left": battle_left,
        "stars": sum(r.get("stars", 0) for r in results),
        "loot": {k: sum(r.get(k, 0) for r in results) for k in ("gold", "elixir", "dark_elixir")},
    }


def advise(sess: CompanionSession, evs: list[CompanionEvent], trouble: str, now: datetime | None = None) -> dict:
    """
    Recommendation after a real-life failure. Mirrors the engine's decisions:
    RESUME, VERIFY, COMPLETE, REROUTE - and never 'just do it again'.
    """
    now = now or utcnow()
    st = state(sess, [e for e in evs if e.kind in STEPS], now)
    phase = st["phase"]
    what = LABELS.get(trouble, trouble).lower()

    if phase == "deployed":
        deployed = next(e for e in reversed(evs) if e.kind == "deployed")
        ago = (now - deployed.created_at).total_seconds()
        battle_s = sess.battle_minutes * 60
        mm, ss = divmod(int(ago), 60)
        if ago < battle_s - 15:
            return {"decision": "RESUME", "emoji": "⚔️", "title": "Your battle is probably still running",
                    "advice": [f"You deployed troops {mm}m {ss}s ago; a battle lasts about {sess.battle_minutes} min.",
                               "Reopen the game and reconnect. The same battle should continue.",
                               "Do NOT start a new attack: your troops are already on the field."],
                    "do_not": "Don't attack again", "phase": phase, "seconds_left": int(battle_s - ago)}
        return {"decision": "VERIFY", "emoji": "🔍", "title": "The battle has most likely ended",
                "advice": [f"Troops were deployed {mm}m {ss}s ago, longer than a battle lasts ({sess.battle_minutes} min).",
                           "Open the battle log in the game and check the result.",
                           "Record it here (stars, destruction, loot) before you attack again."],
                "do_not": "Don't attack before recording the result", "phase": phase, "seconds_left": 0}
    if phase == "base_found":
        return {"decision": "REROUTE", "emoji": "↪️", "title": "That base has probably expired",
                "advice": ["You found a base but had not deployed yet, so nothing was spent.",
                           "Matches expire quickly; after a disconnect you usually return to the village.",
                           "Plan B: search for a new base. Your army is still ready."],
                "do_not": "Nothing to undo", "phase": phase, "seconds_left": None}
    if phase is None:
        return {"decision": "RESUME", "emoji": "▶️", "title": "Nothing was in progress",
                "advice": ["Your journal has no raid in progress, so nothing could be lost or repeated.",
                           st["next_hint"]], "do_not": "Nothing to undo", "phase": phase, "seconds_left": None}
    return {"decision": "RESUME", "emoji": "▶️", "title": f"Safe to continue after the {what}",
            "advice": [f"Your last confirmed step was “{st['phase_label']}”. Nothing risky was in progress.",
                       f"Next: {st['next_hint']}"], "do_not": "Nothing to undo", "phase": phase, "seconds_left": None}


def serialize(sess: CompanionSession, evs: list[CompanionEvent]) -> dict:
    return {
        "id": sess.id, "game": sess.game, "raids_planned": sess.raids_planned, "battle_minutes": sess.battle_minutes,
        "status": sess.status, "created_at": sess.created_at.isoformat() + "Z",
        "ended_at": sess.ended_at.isoformat() + "Z" if sess.ended_at else None,
        "state": state(sess, evs),
        "events": [{"id": e.id, "kind": e.kind, "label": LABELS.get(e.kind, e.kind), "data": e.data,
                    "created_at": e.created_at.isoformat() + "Z"} for e in evs],
    }
