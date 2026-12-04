"""
Session Continuity Manager.

Handles internet disconnection during a simulated raid. Two DIFFERENT things
get recovered and we keep them apart:

  * GAME SESSION recovery  - "what happened to the battle on the server while
                              we were offline?" (scope = GAME_SESSION)
  * WORKFLOW recovery      - "which journal step are we on and is it safe to
                              continue?" (scope = WORKFLOW, done by the
                              reconciliation engine)

Disconnect:
  1. stop issuing simulator actions   (execution -> WAITING_RECONNECT)
  2. persist the execution journal    (single commit)
  3. mark the connection DISCONNECTED
  4. wait for reconnection

Reconnect:
  5. inspect the simulator's actual session status
  6. compare it with the saved journal / RaidSession
  7. CASE 1 ACTIVE  -> resume the same battle
     CASE 2 ENDED   -> record the verified result, continue from the right step
     CASE 3 UNKNOWN -> pause for manual verification, never start a new raid
"""
from __future__ import annotations

from sqlalchemy.orm import Session

from app.core.enums import (ConnectionStatus, Decision, ExecutionStatus, RecoveryScope,
                            RecoveryStatus, SessionStatus)
from app.models import WorkflowExecution, utcnow
from app.services import journal
from app.services.simulator import Simulator, SimulatorError


def handle_disconnect(db: Session, execution: WorkflowExecution, reason: str = "network lost") -> None:
    session = journal.get_session(db, execution.id)
    if execution.status == ExecutionStatus.WAITING_RECONNECT.value:
        return  # already handled
    # 1. Stop issuing new simulator actions.
    execution.status = ExecutionStatus.WAITING_RECONNECT.value
    execution.pause_reason = "Connection lost - waiting for reconnection"
    execution.updated_at = utcnow()
    # 3. Mark the connection as disconnected.
    if session:
        session.connection_status = ConnectionStatus.DISCONNECTED.value
        session.recovery_status = RecoveryStatus.WAITING_FOR_CONNECTION.value
        session.disconnected_at = utcnow()
    step = journal.latest_step(db, execution.id)
    journal.add_recovery_event(
        db, execution,
        scope=RecoveryScope.GAME_SESSION.value,
        trigger="network_disconnect",
        decision=Decision.PAUSE.value,
        reason=f"{reason}: stopped issuing actions, journal persisted, waiting for reconnection",
        journal_state={"step": journal.step_summary(step), "raid": execution.current_raid,
                       "raid_id": session.raid_id if session else None},
        observed_state={"display_state": "CONNECTION_LOST", "network_up": False},
    )
    # 2. Persist the journal (everything above in ONE transaction).
    db.commit()


def reconnect(db: Session, execution: WorkflowExecution, restore_network: bool = True) -> dict:
    """Run the reconnection procedure. Returns a summary for the UI."""
    from app.services.reconciliation_engine import reconcile  # avoid import cycle

    sim = Simulator(execution.sim_id)
    session = journal.get_session(db, execution.id)
    if restore_network:
        try:
            sim.set_network(True)
        except SimulatorError:
            pass  # game server itself unreachable: the observe() below decides

    if session:
        session.connection_status = ConnectionStatus.RECONNECTING.value
        session.recovery_status = RecoveryStatus.RECONCILING.value
        db.commit()

    # 5. Inspect the simulator's ACTUAL session status.
    try:
        snapshot = sim.observe()
    except SimulatorError:
        if session:
            session.connection_status = ConnectionStatus.DISCONNECTED.value
            session.recovery_status = RecoveryStatus.WAITING_FOR_CONNECTION.value
        db.commit()
        return {"case": "STILL_OFFLINE", "decision": Decision.PAUSE.value,
                "reason": "Simulator still unreachable"}

    if session:
        session.connection_status = ConnectionStatus.CONNECTED.value
        session.reconnected_at = utcnow()
        session.last_observation_at = utcnow()

    observed_status = snapshot["session_status"]
    observed_battle = snapshot.get("battle_id")
    saved_battle = session.raid_id if session else None
    saved_status = session.session_status if session else SessionStatus.NONE.value
    obs = journal.compact_observation(snapshot)
    saved = {"raid_id": saved_battle, "session_status": saved_status,
             "last_confirmed_state": session.last_confirmed_state if session else None}

    # 6./7. Compare and decide - GAME SESSION level.
    if observed_status == SessionStatus.UNKNOWN.value:
        case, decision = "CASE_3_UNKNOWN", Decision.PAUSE
        reason = ("Simulator cannot confirm the battle state. Workflow paused for manual "
                  "verification - no new raid will be started.")
    elif saved_battle and observed_battle and saved_battle != observed_battle:
        case, decision = "CONFLICT", Decision.PAUSE
        reason = f"Journal battle {saved_battle} != observed battle {observed_battle} - conflicting evidence"
    elif observed_status == SessionStatus.ACTIVE.value and observed_battle and observed_battle == saved_battle:
        case, decision = "CASE_1_SAME_SESSION_ACTIVE", Decision.RESUME
        reason = f"Same battle {observed_battle} is still ACTIVE - reconnecting to it, no redeploy"
    elif observed_status == SessionStatus.ENDED.value and observed_battle and observed_battle == saved_battle:
        res = snapshot.get("battle_result") or {}
        case, decision = "CASE_2_SESSION_ENDED", Decision.COMPLETE
        reason = (f"Battle {observed_battle} ENDED while offline ({res.get('stars')}★, "
                  f"{res.get('destruction')}%) - cannot be resumed; recording verified result")
    elif observed_battle and not saved_battle:
        case, decision = "BATTLE_NOT_IN_JOURNAL", Decision.VERIFY
        reason = (f"Battle {observed_battle} exists but the journal never confirmed it - "
                  "checking the deploy step's idempotency key")
    else:
        case, decision = "NO_BATTLE_IN_PROGRESS", Decision.RESUME
        reason = "No battle was in progress - continuing workflow reconciliation"

    journal.add_recovery_event(
        db, execution, scope=RecoveryScope.GAME_SESSION.value, trigger="reconnect",
        decision=decision.value, reason=reason, journal_state=saved, observed_state=obs,
    )

    if decision == Decision.PAUSE:
        execution.status = ExecutionStatus.PAUSED.value
        execution.pause_reason = reason
        execution.manual_verification_required = True
        if session:
            session.session_status = (SessionStatus.UNKNOWN.value
                                      if observed_status == SessionStatus.UNKNOWN.value else session.session_status)
            session.recovery_status = RecoveryStatus.MANUAL_VERIFICATION_REQUIRED.value
        db.commit()
        return {"case": case, "decision": decision.value, "reason": reason, "workflow_decision": None}

    if session:
        session.session_status = observed_status if observed_status != SessionStatus.NONE.value else session.session_status
    db.commit()

    # Then WORKFLOW level: reconcile the journal against what we just observed.
    wf = reconcile(db, execution, trigger="reconnect", scope=RecoveryScope.WORKFLOW.value)
    return {"case": case, "decision": decision.value, "reason": reason,
            "workflow_decision": wf.decision.value, "workflow_reason": wf.reason}


def set_server_session_status(execution: WorkflowExecution, status: str) -> dict:
    """Testing control: what the simulator will report about the battle."""
    return Simulator(execution.sim_id).set_session_status(status)
