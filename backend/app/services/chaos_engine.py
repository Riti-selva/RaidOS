"""
Chaos Engine - deterministic, repeatable failure experiments.

Two modes:
  * REPLAY: builds a fresh, private simulator (same seed every time), runs a
    3-raid workflow synchronously, injects the failure during raid 2, lets
    RaidOS recover, and produces a report. Same input -> same report.
  * LIVE:   injects the failure into the currently running execution so you
    can watch the recovery on the Live Monitor.
"""
from __future__ import annotations

import json
import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.enums import ChaosType, ExecutionStatus, StepStatus
from app.models import ChaosTest, RecoveryEvent, Workflow, WorkflowExecution
from app.services import execution_engine as engine
from app.services import journal
from app.services.reconciliation_engine import reconcile
from app.services.session_manager import reconnect
from app.services.simulator import Simulator
from app.services.workflow_engine import create_workflow, sample_graph

CHAOS_WORKFLOW_NAME = "Chaos Test Routine (3 raids)"
CHAOS_SEED = 7

DESCRIPTIONS = {
    ChaosType.NETWORK_DISCONNECT: "Internet drops while the raid-2 battle is running; the battle is still active on reconnect.",
    ChaosType.BACKEND_RESTART: "Backend dies right AFTER sending the raid-2 deploy, before writing COMPLETED.",
    ChaosType.WORKER_INTERRUPTION: "Worker dies right BEFORE sending the raid-2 deploy (STARTED persisted).",
    ChaosType.DELAYED_RESPONSE: "Raid-2 deploy is applied but its response times out.",
    ChaosType.UNEXPECTED_POPUP: "A shop popup blocks the screen during raid-2 search.",
    ChaosType.LOW_LOOT: "The next 3 bases in raid 2 have low loot.",
    ChaosType.UNKNOWN_STATE: "Disconnect during raid-2 battle; on reconnect the server cannot confirm the session.",
    ChaosType.CONFLICTING_JOURNAL: "Journal claims the raid-2 deploy is VERIFIED but the simulator has no record of it.",
    ChaosType.DEPLOY_REJECTED: "The raid-2 match expires as troops are sent: the server rejects the deploy. RaidOS takes Plan B and finds another base.",
    ChaosType.DRY_SPELL: "Raid 2 only finds bases just under the 800K target. RaidOS relaxes the threshold step by step instead of searching forever.",
    ChaosType.SERVER_MAINTENANCE: "The game server goes into maintenance right before the raid-2 deploy. RaidOS waits with back-off and resumes by itself.",
    ChaosType.GAME_CRASH: "The game app crashes right after troops are sent in raid 2. RaidOS restarts the app, finds proof of the deploy and does not send it again.",
    ChaosType.GAME_FREEZE: "The game app freezes during the raid-2 battle. RaidOS force-closes and restarts it, then rejoins the same battle.",
    ChaosType.SESSION_ACTIVE: "Session Continuity case 1: reconnect to the same ACTIVE battle.",
    ChaosType.SESSION_ENDED: "Session Continuity case 2: battle ENDED while offline.",
    ChaosType.SESSION_UNKNOWN: "Session Continuity case 3: session status UNKNOWN on reconnect.",
}


# ---------------------------------------------------------------- helpers
def ensure_chaos_workflow(db: Session, raids: int = 3) -> Workflow:
    name = CHAOS_WORKFLOW_NAME if raids == 3 else f"Chaos Test Routine ({raids} raids)"
    wf = db.scalar(select(Workflow).where(Workflow.name == name))
    if wf:
        from app.services.workflow_engine import upgrade_if_needed
        upgrade_if_needed(db, wf, raids)
        return wf
    return create_workflow(db, name, "Short deterministic workflow used by the Chaos Replay Lab.", sample_graph(raids))


def _run_until(db: Session, ex_id: str, predicate, max_steps: int = 600) -> None:
    for _ in range(max_steps):
        ex = db.get(WorkflowExecution, ex_id)
        db.refresh(ex)
        if predicate(db, ex) or ex.status != ExecutionStatus.RUNNING.value:
            return
        engine.run_step(db, ex_id)


def _at_node(node_type: str, raid: int, status: str | None = None):
    """Predicate: the latest journal step is `node_type` in `raid` (with status)."""
    def pred(db, ex):
        step = journal.latest_step(db, ex.id)
        return (step is not None and step.node_type == node_type and step.raid_number == raid
                and (status is None or step.status == status))
    return pred


def _cursor_at(node_key: str, raid: int):
    def pred(db, ex):
        return ex.current_node_key == node_key and ex.current_raid == raid
    return pred


def _restart_backend(db: Session) -> None:
    """Simulate a process restart: forget everything in memory, keep SQLite."""
    db.expire_all()
    engine.startup_recovery(db)


def _duplicates(sim: Simulator) -> list[str]:
    counts = sim.raw()["key_counts"]
    return [k for k, c in counts.items() if c > 1]


# ---------------------------------------------------------------- replay
DEFAULT_INTENSITY = {ChaosType.LOW_LOOT: 3, ChaosType.SERVER_MAINTENANCE: 3, ChaosType.DRY_SPELL: 8}


def replay(db: Session, chaos_type: str, *, raids: int = 3, at_raid: int = 2, seed: int = CHAOS_SEED,
           intensity: int | None = None, restart_failures: int = 0) -> ChaosTest:
    """
    Deterministic chaos experiment. Configurable: how many raids the workflow
    has, in which raid the failure strikes, the simulator seed, the failure
    intensity (low-loot bases, maintenance refusals, dry-spell bases) and how
    many controlled game-app restarts fail. Defaults = the built-in scenarios.
    """
    from app.core.config import settings
    ct = ChaosType(chaos_type)
    if not 1 <= raids <= 10:
        raise ValueError("raids must be between 1 and 10")
    if not 1 <= at_raid <= raids:
        raise ValueError(f"the failure must strike in a raid between 1 and {raids}")
    level = intensity if intensity is not None else DEFAULT_INTENSITY.get(ct, 1)
    if not 0 <= level <= 30 or not 0 <= restart_failures <= 10:
        raise ValueError("intensity must be 0-30 and restart failures 0-10")
    config = {"raids": raids, "at_raid": at_raid, "seed": seed, "intensity": level, "restart_failures": restart_failures}
    wf = ensure_chaos_workflow(db, raids)
    sim_id = f"chaos-{uuid.uuid4().hex[:8]}"
    sim = Simulator(sim_id, seed=seed)
    sim.reset(seed=seed)
    ex = engine.start_execution(db, wf.id, sim_id=sim_id, is_chaos=True)
    ex_id = ex.id

    expected = "COMPLETED"
    expected_decisions: set[str] = set()
    notes: list[str] = []
    injected_at = None
    saved_state = None
    observed_after = None

    def snapshot_point():
        nonlocal injected_at, saved_state
        e = db.get(WorkflowExecution, ex_id)
        step = journal.latest_step(db, ex_id)
        injected_at = {"raid": e.current_raid, "node": e.current_node_key}
        saved_state = {"step": journal.step_summary(step), "execution_status": e.status,
                       "raids_completed": e.raids_completed}

    events_before = 0

    def mark_events():
        nonlocal events_before
        events_before = len(db.scalars(select(RecoveryEvent).where(RecoveryEvent.execution_id == ex_id)).all())

    # ---- drive to the injection point and inject ------------------------
    if ct in (ChaosType.NETWORK_DISCONNECT, ChaosType.SESSION_ACTIVE, ChaosType.SESSION_ENDED,
              ChaosType.SESSION_UNKNOWN, ChaosType.UNKNOWN_STATE):
        # Wait until the raid-2 battle is running (deploy verified + one tick).
        _run_until(db, ex_id, _at_node("record_result", at_raid))
        engine.run_step(db, ex_id)  # battle progresses a bit
        snapshot_point(); mark_events()
        sim.set_network(False)
        engine.run_step(db, ex_id)  # RaidOS notices -> WAITING_RECONNECT
        observed_after = journal.compact_observation(sim.peek())
        ex = db.get(WorkflowExecution, ex_id)
        notes.append(f"After disconnect execution status = {ex.status}")
        deploys_before = sim.raw()["deploy_count"]

        if ct in (ChaosType.NETWORK_DISCONNECT, ChaosType.SESSION_ACTIVE):
            sim.set_session_status("ACTIVE")
            expected_decisions = {"RESUME"}
        elif ct == ChaosType.SESSION_ENDED:
            sim.set_session_status("ENDED")
            expected_decisions = {"COMPLETE"}
        else:
            sim.set_session_status("UNKNOWN")
            expected_decisions = {"PAUSE"}

        summary = reconnect(db, ex, restore_network=True)
        notes.append(f"Reconnect: {summary['case']} -> {summary['decision']}")
        ex = db.get(WorkflowExecution, ex_id)

        if ct in (ChaosType.SESSION_UNKNOWN, ChaosType.UNKNOWN_STATE):
            # Prove that NOTHING happened while paused.
            for _ in range(5):
                engine.run_step(db, ex_id)
            new_deploys = sim.raw()["deploy_count"] - deploys_before
            notes.append(f"While UNKNOWN: execution {db.get(WorkflowExecution, ex_id).status}, "
                         f"new deployments = {new_deploys}")
            if ct == ChaosType.SESSION_UNKNOWN:
                expected = "PAUSED"
            else:
                # Operator verifies manually: the battle is still active.
                sim.set_session_status("ACTIVE")
                reconnect(db, db.get(WorkflowExecution, ex_id), restore_network=True)
                notes.append("Operator manually confirmed the battle is ACTIVE -> resumed")

    elif ct in (ChaosType.BACKEND_RESTART, ChaosType.WORKER_INTERRUPTION):
        _run_until(db, ex_id, _cursor_at("deploy", at_raid))
        snapshot_point(); mark_events()
        ex = db.get(WorkflowExecution, ex_id)
        fault = "crash_after_action" if ct == ChaosType.BACKEND_RESTART else "crash_before_action"
        ex.fault_injection = f"{fault}:execute_deployment"
        db.commit()
        try:
            engine.run_until_idle(db, ex_id, 10)
        except engine.SimulatedCrash as crash:
            notes.append(f"Simulated crash: {crash}")
        step = journal.latest_step(db, ex_id)
        notes.append(f"Journal after crash: {step.node_key} = {step.status} "
                     f"(simulator applied it: {sim.key_count(step.idempotency_key) > 0})")
        observed_after = journal.compact_observation(sim.peek())
        _restart_backend(db)
        expected_decisions = {"COMPLETE"} if ct == ChaosType.BACKEND_RESTART else {"RETRY"}

    elif ct == ChaosType.DELAYED_RESPONSE:
        _run_until(db, ex_id, _cursor_at("deploy", at_raid))
        snapshot_point(); mark_events()
        sim.delay_next_response()
        engine.run_step(db, ex_id)  # deploy applied, response lost -> UNKNOWN
        step = journal.latest_step(db, ex_id)
        notes.append(f"After timeout the step is {step.status}")
        observed_after = journal.compact_observation(sim.peek())
        expected_decisions = {"VERIFY", "COMPLETE"}

    elif ct == ChaosType.UNEXPECTED_POPUP:
        _run_until(db, ex_id, _cursor_at("search", at_raid))
        snapshot_point(); mark_events()
        sim.inject_popup("Limited offer! 80% off gem pack")
        observed_after = journal.compact_observation(sim.peek())
        expected_decisions = {"RESUME"}

    elif ct == ChaosType.LOW_LOOT:
        _run_until(db, ex_id, _cursor_at("search", at_raid))
        snapshot_point(); mark_events()
        sim.force_low_loot(level)
        observed_after = journal.compact_observation(sim.peek())
        notes.append(f"Next {level} bases forced below the 800K threshold")

    elif ct == ChaosType.DEPLOY_REJECTED:
        _run_until(db, ex_id, _cursor_at("deploy", at_raid))
        snapshot_point(); mark_events()
        sim.reject_next("deploy_troops")
        observed_after = journal.compact_observation(sim.peek())
        notes.append("Server will reject the next deployment (match expired); nothing is applied")
        expected_decisions = {"REROUTE"}

    elif ct == ChaosType.GAME_CRASH:
        _run_until(db, ex_id, _cursor_at("deploy", at_raid))
        snapshot_point(); mark_events()
        if restart_failures:
            sim.fail_next_restarts(restart_failures)
        sim.crash_app(after_next_action=True)
        notes.append("Game app will crash right after applying the next action (deploy)")
        observed_after = journal.compact_observation(sim.peek())
        expected_decisions = {"RESTART"}

    elif ct == ChaosType.GAME_FREEZE:
        _run_until(db, ex_id, _at_node("record_result", at_raid))
        snapshot_point(); mark_events()
        if restart_failures:
            sim.fail_next_restarts(restart_failures)
        sim.freeze_app()
        notes.append("Game app frozen mid-battle")
        observed_after = journal.compact_observation(sim.peek())
        expected_decisions = {"RESTART"}

    elif ct == ChaosType.SERVER_MAINTENANCE:
        _run_until(db, ex_id, _cursor_at("deploy", at_raid))
        snapshot_point(); mark_events()
        sim.start_maintenance(level)
        observed_after = journal.compact_observation(sim.peek())
        notes.append(f"Server refuses the next {level} requests (maintenance); nothing is applied")
        expected_decisions = {"WAIT"}
        if level > settings.max_maintenance_tries:
            expected = "PAUSED"

    elif ct == ChaosType.DRY_SPELL:
        _run_until(db, ex_id, _cursor_at("search", at_raid))
        snapshot_point(); mark_events()
        sim.force_mediocre_loot(level)
        observed_after = journal.compact_observation(sim.peek())
        notes.append(f"Next {level} bases have 690K-780K loot (just under the 800K target)")

    elif ct == ChaosType.CONFLICTING_JOURNAL:
        _run_until(db, ex_id, _at_node("execute_deployment", at_raid, StepStatus.VERIFIED.value))
        snapshot_point(); mark_events()
        step = journal.latest_step(db, ex_id)
        # Corrupt the journal: the key now points at an action the simulator never saw.
        step.idempotency_key = f"forged-{step.idempotency_key}"
        db.commit()
        notes.append("Journal corrupted: VERIFIED deploy now references an unknown idempotency key")
        observed_after = journal.compact_observation(sim.peek())
        reconcile(db, db.get(WorkflowExecution, ex_id), trigger="backend_restart")
        expected = "PAUSED"
        expected_decisions = {"PAUSE"}

    # ---- let it run to the end -----------------------------------------
    engine.run_until_idle(db, ex_id, 1500)
    ex = db.get(WorkflowExecution, ex_id)
    db.refresh(ex)

    events = db.scalars(select(RecoveryEvent).where(RecoveryEvent.execution_id == ex_id)
                        .order_by(RecoveryEvent.id)).all()[events_before:]
    raw = sim.raw()
    dups = _duplicates(sim)
    decisions = [e.decision for e in events]

    if ct in (ChaosType.GAME_CRASH, ChaosType.GAME_FREEZE) and restart_failures >= settings.max_app_restarts:
        expected = "PAUSED"          # the app never comes back: RaidOS must ask a person
        notes.append(f"{restart_failures} restarts fail on purpose (limit {settings.max_app_restarts}): expect a manual pause")
    checks = {
        "no_duplicate_actions": not dups,
        "final_status_ok": ex.status == expected,
        "expected_decision_seen": (not expected_decisions) or bool(expected_decisions & set(decisions)),
        "deploys_match_battles": raw["deploy_count"] == ex.raids_completed
        or ex.status == ExecutionStatus.PAUSED.value,
    }
    if ct == ChaosType.LOW_LOOT:
        threshold_ok = all((s.get("loot_total") or 0) >= 800000 for s in _deploy_loot(db, ex_id))
        checks["no_deploy_on_low_loot"] = threshold_ok
        searches = sum(1 for _ in _steps(db, ex_id, "search_match", 2))
        notes.append(f"Raid 2 needed {searches} searches (low-loot branch taken {searches - 1}x)")
    if ct == ChaosType.DRY_SPELL:
        relaxed = [c for c in _steps(db, ex_id, "condition", 2)
                   if "adaptive" in ((c.evidence or {}).get("verification") or "")]
        checks["adaptive_threshold_used"] = any((c.evidence or {}).get("branch") == "true" for c in relaxed)
        if relaxed:
            notes.append(f"Deployed after relaxing: {(relaxed[-1].evidence or {}).get('verification')}")
    if ct == ChaosType.DEPLOY_REJECTED:
        checks["rejected_deploy_not_counted"] = raw["deploy_count"] == ex.raids_completed
    if ct == ChaosType.UNEXPECTED_POPUP:
        checks["popup_handled"] = "unexpected_popup" in [e.trigger for e in events]

    report = {
        "failure_type": ct.value,
        "description": DESCRIPTIONS.get(ct, ""),
        "execution_id": ex_id,
        "injected_at": injected_at,
        "last_saved_state": saved_state,
        "observed_state": observed_after,
        "reconciliation": [
            {"scope": e.scope, "trigger": e.trigger, "decision": e.decision, "reason": e.reason,
             "action_repeated": e.action_repeated} for e in events
        ],
        "recovery_decision": _main_decision(events),
        "action_repeated": bool(dups),
        "safe_retries": sum(1 for e in events if e.action_repeated),
        "duplicate_keys": dups,
        "deploy_count": raw["deploy_count"],
        "raids_completed": ex.raids_completed,
        "final_status": ex.status,
        "expected_final_status": expected,
        "checks": checks,
        "notes": notes,
        "config": config,
    }
    passed = all(checks.values())
    test = ChaosTest(chaos_type=ct.value, mode="replay", execution_id=ex_id, passed=passed,
                     report_json=json.dumps(report, default=str))
    db.add(test)
    db.commit()
    return test


def _main_decision(events: list[RecoveryEvent]) -> str:
    """The headline decision of a scenario (the disconnect event itself is not a decision)."""
    for e in events:
        if e.trigger == "reconnect" and e.scope == "GAME_SESSION":
            return e.decision
    decisions = [e.decision for e in events if e.trigger != "network_disconnect"]
    for d in ("PAUSE", "RESTART", "REROUTE", "WAIT", "COMPLETE", "RETRY", "VERIFY", "RESUME"):
        if d in decisions:
            return d
    return "RESUME"


def _steps(db: Session, ex_id: str, node_type: str, raid: int | None = None):
    from app.models import ExecutionStep
    q = select(ExecutionStep).where(ExecutionStep.execution_id == ex_id, ExecutionStep.node_type == node_type)
    if raid is not None:
        q = q.where(ExecutionStep.raid_number == raid)
    return db.scalars(q).all()


def _deploy_loot(db: Session, ex_id: str):
    """Loot of the base each deployment was made on (from the preceding check_loot)."""
    from app.models import ExecutionStep
    steps = db.scalars(select(ExecutionStep).where(ExecutionStep.execution_id == ex_id)
                       .order_by(ExecutionStep.seq)).all()
    out, last_loot = [], None
    for s in steps:
        if s.node_type == "check_loot" and s.evidence:
            last_loot = (s.evidence.get("observation") or {}).get("loot_total")
        if s.node_type == "execute_deployment" and s.status == StepStatus.VERIFIED.value:
            out.append({"loot_total": last_loot})
    return out


# ---------------------------------------------------------------- live injection
def inject_live(db: Session, chaos_type: str, execution: WorkflowExecution) -> dict:
    """Inject a failure into a running execution. The runner does the rest."""
    ct = ChaosType(chaos_type)
    sim = Simulator(execution.sim_id)
    msg = ""
    if ct in (ChaosType.NETWORK_DISCONNECT, ChaosType.SESSION_ACTIVE, ChaosType.SESSION_ENDED):
        sim.set_network(False)
        msg = "Network cable pulled. Use Reconnect on the Session Continuity page."
    elif ct == ChaosType.BACKEND_RESTART:
        execution.fault_injection = "crash_after_action"
        msg = "The backend will crash right after its next simulator action, then restart."
    elif ct == ChaosType.WORKER_INTERRUPTION:
        execution.fault_injection = "crash_before_action"
        msg = "The worker will die right before its next simulator action, then restart."
    elif ct == ChaosType.DELAYED_RESPONSE:
        sim.delay_next_response()
        msg = "The next simulator response will time out (action still applied)."
    elif ct == ChaosType.UNEXPECTED_POPUP:
        sim.inject_popup()
        msg = "Popup shown on the simulator screen."
    elif ct == ChaosType.LOW_LOOT:
        sim.force_low_loot(3)
        msg = "Next 3 bases will have low loot."
    elif ct == ChaosType.DEPLOY_REJECTED:
        sim.reject_next("deploy_troops")
        msg = "The next deployment will be rejected (match expired). Watch RaidOS take Plan B."
    elif ct == ChaosType.GAME_CRASH:
        sim.crash_app(after_next_action=True)
        msg = "The game app will crash right after its next action. Watch RaidOS restart it and check before resending."
    elif ct == ChaosType.GAME_FREEZE:
        sim.freeze_app()
        msg = "The game app is frozen. Watch RaidOS force-close it, restart it and verify the real state."
    elif ct == ChaosType.SERVER_MAINTENANCE:
        sim.start_maintenance(3)
        msg = "Server maintenance: the next 3 requests are refused. Watch RaidOS wait and resume by itself."
    elif ct == ChaosType.DRY_SPELL:
        sim.force_mediocre_loot(8)
        msg = "Next 8 bases are just under 800K. Watch the threshold adapt."
    elif ct in (ChaosType.UNKNOWN_STATE, ChaosType.SESSION_UNKNOWN):
        sim.set_session_status("UNKNOWN")
        msg = "Simulator can no longer confirm the session state."
    elif ct == ChaosType.CONFLICTING_JOURNAL:
        step = journal.latest_step(db, execution.id)
        if step is not None and step.status == StepStatus.VERIFIED.value and step.action not in ("observe_only",):
            step.idempotency_key = f"forged-{step.idempotency_key}"
        else:
            # Make the latest verified simulator step look forged.
            from app.models import ExecutionStep
            target = db.scalar(select(ExecutionStep).where(
                ExecutionStep.execution_id == execution.id, ExecutionStep.status == StepStatus.VERIFIED.value,
                ExecutionStep.node_type.in_(["search_match", "execute_deployment", "retrain_army"]))
                .order_by(ExecutionStep.seq.desc()))
            if target:
                target.idempotency_key = f"forged-{target.idempotency_key}"
                # make it the step under reconciliation
                execution.step_seq += 1
                target.seq = execution.step_seq
        db.commit()
        reconcile(db, execution, trigger="journal_audit")
        msg = "Journal corrupted and audited - RaidOS should pause safely."
    db.commit()
    test = ChaosTest(chaos_type=ct.value, mode="live", execution_id=execution.id, passed=True,
                     report_json=json.dumps({"failure_type": ct.value, "message": msg,
                                             "description": DESCRIPTIONS.get(ct, "")}))
    db.add(test)
    db.commit()
    return {"chaos_type": ct.value, "message": msg, "test_id": test.id}
