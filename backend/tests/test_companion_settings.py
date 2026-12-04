"""Real Game Companion advice and the Settings API."""
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.main import app
from app.models import CompanionEvent, CompanionSession, utcnow
from app.services import companion


def _sess(db, *kinds_ago):
    """kinds_ago: (kind, seconds_ago) in chronological order."""
    s = CompanionSession(game="Clash of Clans", battle_minutes=3)
    db.add(s)
    db.commit()
    now = utcnow()
    for kind, ago in kinds_ago:
        db.add(CompanionEvent(session_id=s.id, kind=kind, data_json="{}", created_at=now - timedelta(seconds=ago)))
    db.commit()
    return s, companion.events(db, s.id), now


def test_disconnect_during_real_battle_says_do_not_attack_again(db):
    s, evs, now = _sess(db, ("army_ready", 200), ("base_found", 120), ("deployed", 60))
    a = companion.advise(s, evs, "disconnected", now)
    assert a["decision"] == "RESUME" and "Don't attack again" == a["do_not"]
    assert 100 < a["seconds_left"] <= 120


def test_long_after_deploy_means_verify_result_first(db):
    s, evs, now = _sess(db, ("deployed", 400))
    assert companion.advise(s, evs, "app_closed", now)["decision"] == "VERIFY"


def test_base_found_but_not_deployed_takes_plan_b(db):
    s, evs, now = _sess(db, ("army_ready", 100), ("base_found", 30))
    assert companion.advise(s, evs, "disconnected", now)["decision"] == "REROUTE"


def test_state_counts_results_from_the_journal(db):
    s, evs, now = _sess(db, ("deployed", 300), ("battle_result", 200), ("home", 100))
    st = companion.state(s, evs, now)
    assert st["raids_done"] == 1 and st["next_step"] == "army_ready"


def test_invalid_result_rejected():
    with pytest.raises(ValueError):
        companion.validate("battle_result", {"stars": 5})


def test_companion_and_settings_api(db):
    with TestClient(app) as c:
        sid = c.post("/api/companion/sessions", json={"game": "Clash of Clans"}).json()["id"]
        c.post(f"/api/companion/sessions/{sid}/events", json={"kind": "deployed"})
        r = c.post(f"/api/companion/sessions/{sid}/trouble", json={"what": "disconnected"}).json()
        assert r["advice"]["decision"] == "RESUME"
        old = settings.max_reroutes_per_raid
        r = c.put("/api/settings", json={"max_reroutes_per_raid": 7, "sound": False})
        assert r.status_code == 200 and settings.max_reroutes_per_raid == 7
        assert r.json()["values"]["sound"] is False
        assert c.put("/api/settings", json={"max_reroutes_per_raid": 999}).status_code == 400
        settings.max_reroutes_per_raid = old
