"""
Execution Engine - runs a workflow one proof-carrying step at a time.

`run_step()` does exactly ONE unit of work and returns. The live runner
(app/services/runner.py) calls it in a loop with a small delay; tests call it
directly. All progress is stored in SQLite, never only in memory.

Lifecycle of a step that talks to the simulator
-----------------------------------------------
  PENDING  -> created in the journal (committed)
  STARTED  -> intent persisted BEFORE the action is sent (write-ahead)
  (send action with the step's idempotency key)
  COMPLETED-> simulator answered (committed)
  VERIFIED -> expected outcome proven by observation + evidence (committed,
              together with the cursor move, in one transaction)

If anything goes wrong while a step is STARTED / COMPLETED / UNKNOWN, the
engine never re-sends it directly. It always asks the reconciliation engine.
"""
from __future__ import annotations

import json

from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.enums import (ConnectionStatus, ExecutionStatus, RecoveryScope, RecoveryStatus,
                            SessionStatus, SimState, StepStatus)
from app.models import ExecutionStep, RaidSession, Workflow, WorkflowExecution, WorkflowVersion, utcnow
from app.services import journal, safety_manager
from app.services.proof_engine import get_contract, precondition_met, verify
from app.services.reconciliation_engine import OBSERVE_ONLY, reconcile
from app.services.session_manager import handle_disconnect, reconnect
from app.services.simulator import Simulator, SimulatorError
from app.services.step_effects import finalize_verified_step
from app.services.fallback_engine import handle_safe_failure
from app.services.game_recovery import recover_game_app
from app.services.workflow_engine import find_node, node_config, node_type_of, start_node, total_raids

IN_FLIGHT = {StepStatus.STARTED.value, StepStatus.COMPLETED.value, StepStatus.UNKNOWN.value}


class SimulatedCrash(Exception):
    """Raised by chaos fault injection to imitate the backend process dying."""


class FencedOut(Exception):
    """A worker whose fencing token is outdated tried to act. It must stop."""


# ---------------------------------------------------------------- worker leases
def acquire_lease(db: Session, execution_id: str, owner: str) -> int:
    """
    Take over a run: bump the fencing token so any older worker (frozen, slow,
    or presumed dead) is fenced out the moment it tries to act again.
    """
    from datetime import timedelta
    ex = db.get(WorkflowExecution, execution_id)
    ex.fence_token = (ex.fence_token or 0) + 1
    ex.lease_owner = owner
    ex.lease_until = utcnow() + timedelta(seconds=settings.lease_seconds)
    db.commit()
    return ex.fence_token


def renew_lease(db: Session, execution_id: str, fence: int) -> None:
    from datetime import timedelta
    ex = db.get(WorkflowExecution, execution_id)
    db.refresh(ex)
    if ex.fence_token != fence:
        raise FencedOut(f"token {fence} is outdated (current {ex.fence_token}, owner {ex.lease_owner})")
    ex.lease_until = utcnow() + timedelta(seconds=settings.lease_seconds)
    db.commit()


def effective_config(execution: WorkflowExecution, node: dict) -> dict:
    """Node config + live overrides for THIS run (the pinned version is never edited)."""
    cfg = dict(node_config(node))
    o = execution.context.get("overrides", {})
    t = node_type_of(node)
    if t == "condition" and "loot_threshold" in o:
        cfg["value"] = o["loot_threshold"]
    if t == "execute_deployment" and "strategy" in o:
        cfg["strategy"] = o["strategy"]
    if t == "manage_resources" and "spend_gold" in o:
        cfg["spend_gold"] = o["spend_gold"]
    return cfg


# ---------------------------------------------------------------- start / control
def start_execution(db: Session, workflow_id: int, sim_id: str = "main", is_chaos: bool = False,
                    version_id: int | None = None) -> WorkflowExecution:
    wf = db.get(Workflow, workflow_id)
    if wf is None:
        raise ValueError("Workflow not found")
    # WORKFLOW FIXATE: pin the execution to the current immutable version.
    version = db.get(WorkflowVersion, version_id or wf.current_version_id)
    graph = version.graph
    raids = total_raids(graph)
    if raids > settings.max_raids:
        raise ValueError(f"Raid limit exceeded ({raids} > {settings.max_raids})")

    execution = WorkflowExecution(
        workflow_id=wf.id, version_id=version.id, workflow_name=wf.name,
        version_number=version.version_number, sim_id=sim_id,
        status=ExecutionStatus.RUNNING.value, current_node_key=start_node(graph)["id"],
        total_raids=raids, is_chaos=is_chaos,
    )
    db.add(execution)
    db.flush()
    snap = Simulator(sim_id).peek()
    db.add(RaidSession(
        execution_id=execution.id, workflow_id=wf.id,
        last_confirmed_state=snap["state"],
        connection_status=ConnectionStatus.CONNECTED.value if snap["network_up"] else ConnectionStatus.DISCONNECTED.value,
        session_status=SessionStatus.NONE.value, last_observation_at=utcnow(),
    ))
    journal.log(db, execution.id, f"Execution started: '{wf.name}' v{version.version_number}, {raids} raids")
    db.commit()
    return execution


def pause(db: Session, execution: WorkflowExecution, reason: str = "Paused by user") -> None:
    if execution.status in (ExecutionStatus.RUNNING.value, ExecutionStatus.RECOVERING.value):
        execution.status = ExecutionStatus.PAUSED.value
        execution.pause_reason = reason
        journal.log(db, execution.id, reason, "warn")
        db.commit()


def resume(db: Session, execution: WorkflowExecution) -> dict:
    """Resuming ALWAYS reconciles first - we never trust that nothing changed."""
    if execution.status not in (ExecutionStatus.PAUSED.value, ExecutionStatus.RECOVERING.value):
        return {"decision": None, "reason": f"cannot resume from {execution.status}"}
    execution.status = ExecutionStatus.RECOVERING.value
    db.commit()
    result = reconcile(db, execution, trigger="manual_resume")
    return {"decision": result.decision.value, "reason": result.reason}


def stop(db: Session, execution: WorkflowExecution, reason: str = "Stopped by user") -> None:
    if execution.status not in (ExecutionStatus.COMPLETED.value, ExecutionStatus.STOPPED.value):
        execution.status = ExecutionStatus.STOPPED.value
        execution.pause_reason = reason
        execution.ended_at = utcnow()
        journal.log(db, execution.id, reason, "error")
        db.commit()


def confirm_pending(db: Session, execution: WorkflowExecution) -> dict:
    """Human approves a sensitive (simulated) operation, then we resume."""
    pending = execution.context.get("pending_confirmation")
    if not pending:
        return {"decision": None, "reason": "nothing to confirm"}
    approved = execution.context.get("approved_confirmations", [])
    approved.append(pending)
    execution.set_context(approved_confirmations=approved, pending_confirmation=None)
    journal.log(db, execution.id, f"Operator confirmed sensitive step {pending}", "warn")
    db.commit()
    return resume(db, execution)


def _journal_matches_checkpoint(db: Session, ex: WorkflowExecution) -> bool:
    """
    The journal must never be behind its newest checkpoint. If it is (damaged or
    restored-from-old-backup journal), do not guess: pause and ask a person.
    """
    from sqlalchemy import select as _select
    from app.models import Checkpoint
    cp = db.scalar(_select(Checkpoint).where(Checkpoint.execution_id == ex.id).order_by(Checkpoint.id.desc()))
    last = journal.latest_step(db, ex.id)
    if cp is None or (ex.raids_completed >= cp.raids_completed and last is not None and last.seq >= cp.step_seq):
        return True
    ex.status = ExecutionStatus.PAUSED.value
    ex.manual_verification_required = True
    ex.pause_reason = (f"Journal is behind its checkpoint (checkpoint after raid {cp.raid_number}, step #{cp.step_seq}). "
                       "Not continuing automatically - please verify the game state.")
    journal.add_recovery_event(db, ex, scope=RecoveryScope.WORKFLOW.value, trigger="checkpoint_mismatch",
                               decision="PAUSE", reason=ex.pause_reason,
                               journal_state={"step": journal.step_summary(last), "raids_completed": ex.raids_completed},
                               observed_state={"checkpoint_raid": cp.raid_number, "checkpoint_step": cp.step_seq})
    db.commit()
    return False


def startup_recovery(db: Session) -> list[str]:
    """
    Called when the backend (re)starts. Every execution that was RUNNING or
    RECOVERING when the process died is reconciled before it may continue.
    """
    from sqlalchemy import select
    rows = db.scalars(select(WorkflowExecution).where(WorkflowExecution.status.in_(
        [ExecutionStatus.RUNNING.value, ExecutionStatus.RECOVERING.value]))).all()
    resumed = []
    for ex in rows:
        if not _journal_matches_checkpoint(db, ex):
            continue
        ex.status = ExecutionStatus.RECOVERING.value
        journal.log(db, ex.id, "Backend restarted - reconciling journal with simulator", "warn")
        db.commit()
        result = reconcile(db, ex, trigger="backend_restart")
        if ex.status == ExecutionStatus.RUNNING.value:
            resumed.append(ex.id)
        _ = result
    return resumed


# ---------------------------------------------------------------- the step loop
def run_step(db: Session, execution_id: str, fence: int | None = None) -> str:
    """Perform one unit of work. Returns a short outcome string."""
    execution = db.get(WorkflowExecution, execution_id)
    if execution is None:
        return "missing"
    db.refresh(execution)
    if fence is not None and execution.fence_token != fence:
        raise FencedOut(f"token {fence} is outdated (current {execution.fence_token})")

    # While disconnected: issue NO actions, just watch for the link to return.
    if execution.status == ExecutionStatus.WAITING_RECONNECT.value:
        if Simulator(execution.sim_id).peek()["network_up"]:
            reconnect(db, execution, restore_network=False)
            return "reconnected"
        return "waiting_reconnect"

    if execution.status != ExecutionStatus.RUNNING.value:
        return "idle"

    # Execution timeout: a run that takes far too long is paused, not left running forever.
    if execution.started_at and (utcnow() - execution.started_at).total_seconds() > settings.execution_timeout_min * 60:
        return _pause(db, execution, None, f"Execution timeout: running longer than {settings.execution_timeout_min} min")

    # Server maintenance back-off: sit out the planned number of ticks first.
    wait = execution.context.get("maintenance_wait", 0)
    if wait > 0:
        execution.set_context(maintenance_wait=wait - 1)
        db.commit()
        return "waiting_maintenance"

    sim = Simulator(execution.sim_id)
    graph = journal.get_graph(db, execution)
    session = journal.get_session(db, execution.id)

    # 1. Observe the simulator. If we cannot, the session manager takes over.
    try:
        snapshot = sim.observe()
    except SimulatorError as err:
        if err.code == SimulatorError.CONNECTION_LOST:
            handle_disconnect(db, execution)
            return "disconnected"
        if err.code == SimulatorError.APP_CRASHED:
            return recover_game_app(db, execution, "The game app is not running")
        raise
    if snapshot.get("app") == "FROZEN":
        return recover_game_app(db, execution, "The game app froze (no response to input)")
    if session:
        session.last_observation_at = utcnow()
        session.connection_status = ConnectionStatus.CONNECTED.value

    # 2. Unknown session -> reconciliation will pause safely.
    if snapshot["session_status"] == SessionStatus.UNKNOWN.value:
        reconcile(db, execution, trigger="session_unknown", scope=RecoveryScope.GAME_SESSION.value)
        return "paused_unknown"

    # 3. Unexpected popup: dismissing it is safe and idempotent.
    if snapshot.get("popup"):
        _handle_popup(db, execution, sim, snapshot)
        return "popup_dismissed"

    # 4. An in-flight step is NEVER re-sent blindly: reconcile it.
    step = journal.latest_step(db, execution.id)
    if step is not None and step.status in IN_FLIGHT:
        result = reconcile(db, execution, trigger="in_flight_step")
        return f"reconciled:{result.decision.value}"

    node = find_node(graph, execution.current_node_key)
    if node is None:
        execution.status = ExecutionStatus.COMPLETED.value
        execution.ended_at = utcnow()
        db.commit()
        return "completed"

    node_type = node_type_of(node)
    config = effective_config(execution, node)
    contract = get_contract(node_type)

    # 5. Create (or reuse) the PENDING journal entry for this node.
    if step is None or not (step.status == StepStatus.PENDING.value and step.node_key == node["id"]):
        step = _create_step(db, execution, node, contract)

    # 6. Steps that do not touch the simulator: verify immediately.
    if node_type in ("start", "end", "condition", "repeat"):
        finalize_verified_step(db, execution, step, graph, snapshot, None, contract.verification_rule)
        return f"verified:{node['id']}"

    if node_type == "check_loot":
        if not precondition_met(contract, snapshot) or not snapshot.get("loot"):
            return _pause(db, execution, step, f"Check Loot expected MATCH_FOUND, observed {snapshot['state']}")
        finalize_verified_step(db, execution, step, graph, snapshot, None,
                               f"loot {snapshot['loot']['total']:,} on {snapshot['loot']['base_id']}")
        return f"verified:{node['id']}"

    if node_type == "check_army" and snapshot.get("army_ready") and snapshot["state"] in contract.precondition_states:
        step.action = OBSERVE_ONLY  # army already ready: nothing to send
        finalize_verified_step(db, execution, step, graph, snapshot, None, "observation: army_ready == true")
        return f"verified:{node['id']}"

    # 7. Precondition check against the OBSERVED state.
    if not precondition_met(contract, snapshot):
        if node_type == "record_result" and snapshot["state"] == SimState.BATTLE_ACTIVE.value:
            snap = sim.advance_time()  # battle still running - let the clock tick
            if session:
                session.raid_id = session.raid_id or snap.get("battle_id")
                session.session_status = snap["session_status"]
                session.last_confirmed_state = snap["state"]
            journal.log(db, execution.id, f"Battle {snap.get('battle_id')} in progress: {snap['battle_progress']}%")
            db.commit()
            return "battle_in_progress"
        # Nothing was sent, so the game is unchanged: a Plan B is safe here.
        return handle_safe_failure(db, execution, step, node, graph,
                                   f"precondition failed for {node['id']}: expected {contract.precondition}, observed {snapshot['state']}",
                                   _pause)

    # 8. Safety checks (limits, manual confirmation of sensitive operations).
    safety = safety_manager.check_step(execution, node_type, config, step.idempotency_key)
    if not safety.allowed:
        if safety.needs_confirmation:
            # Sensitive operations always wait for a person - never rerouted.
            execution.set_context(pending_confirmation=step.idempotency_key)
            return _pause(db, execution, step, safety.reason)
        return handle_safe_failure(db, execution, step, node, graph, safety.reason, _pause)

    # 9. WRITE-AHEAD: persist STARTED before sending anything.
    fault = _take_fault(execution, node_type)
    step.status = StepStatus.STARTED.value
    step.started_at = utcnow()
    step.attempts = max(step.attempts, 1) if step.attempts else 1
    step.updated_at = utcnow()
    journal.log(db, execution.id, f"→ {node['id']}: sending '{contract.action}' key={step.idempotency_key}")
    db.commit()

    if fault == "crash_before_action":
        raise SimulatedCrash(f"worker died before sending {contract.action}")

    # 10. Send the action with its idempotency key.
    try:
        response = sim.perform(contract.action, step.idempotency_key, safety_manager.clamp_params(node_type, config))
    except SimulatorError as err:
        return _handle_action_error(db, execution, step, err, node=node, graph=graph)

    if fault == "crash_after_action":
        # The simulator applied the action, but we die before writing COMPLETED.
        raise SimulatedCrash(f"backend died after sending {contract.action}")

    if execution.context.get("maintenance_tries"):
        tries = execution.context["maintenance_tries"]
        execution.set_context(maintenance_tries=0, maintenance_wait=0)
        journal.log(db, execution.id, f"Server is back: '{contract.action}' accepted after {tries} automatic retries", "success")

    step.status = StepStatus.COMPLETED.value
    step.completed_at = utcnow()
    step.response_json = json.dumps(response["event"], default=str)
    db.commit()

    # 11. Verify with a FRESH observation + the recorded evidence.
    try:
        observed = sim.observe()
        evidence = sim.find_evidence(step.idempotency_key)
    except SimulatorError as err:
        return _handle_action_error(db, execution, step, err, applied_maybe=True)
    ok, explanation = verify(node_type, observed, evidence)
    if ok:
        finalize_verified_step(db, execution, step, graph, observed, evidence, explanation)
        return f"verified:{node['id']}"
    journal.log(db, execution.id, f"Verification pending for {node['id']}: {explanation}", "warn")
    db.commit()
    return "unverified"


# ---------------------------------------------------------------- helpers
def _create_step(db: Session, execution: WorkflowExecution, node: dict, contract) -> ExecutionStep:
    execution.step_seq += 1
    seq = execution.step_seq
    step = ExecutionStep(
        execution_id=execution.id, seq=seq, raid_number=execution.current_raid,
        node_key=node["id"], node_type=node_type_of(node), action=contract.action or node_type_of(node),
        precondition=contract.precondition, expected_result=contract.expected_result,
        verification_rule=contract.verification_rule, retry_policy=contract.retry_policy.value,
        status=StepStatus.PENDING.value,
        # One idempotency key per LOGICAL action. Retries reuse it.
        idempotency_key=f"{execution.id}:{seq:05d}:{node['id']}",
    )
    db.add(step)
    db.commit()
    return step


def _pause(db: Session, execution: WorkflowExecution, step: ExecutionStep | None, reason: str) -> str:
    execution.status = ExecutionStatus.PAUSED.value
    execution.pause_reason = reason
    execution.updated_at = utcnow()
    journal.log(db, execution.id, f"PAUSED: {reason}", "warn")
    db.commit()
    return "paused"


def _take_fault(execution: WorkflowExecution, node_type: str) -> str | None:
    """Consume a chaos fault planned for this node type (format 'fault:node_type')."""
    if not execution.fault_injection:
        return None
    fault, _, target = execution.fault_injection.partition(":")
    if target and target != node_type:
        return None
    execution.fault_injection = None
    return fault


def _handle_popup(db: Session, execution: WorkflowExecution, sim: Simulator, snapshot: dict) -> None:
    key = f"{execution.id}:popup:{snapshot['recent_events'][-1]['seq'] if snapshot['recent_events'] else 0}"
    sim.perform("dismiss_popup", key)
    journal.add_recovery_event(
        db, execution, scope=RecoveryScope.WORKFLOW.value, trigger="unexpected_popup",
        decision="RESUME", reason=f"Dismissed popup '{snapshot['popup']}' (safe, idempotent) - no workflow action repeated",
        journal_state={"step": journal.step_summary(journal.latest_step(db, execution.id))},
        observed_state=journal.compact_observation(snapshot),
    )
    db.commit()


def _handle_action_error(db: Session, execution: WorkflowExecution, step: ExecutionStep,
                         err: SimulatorError, applied_maybe: bool = False,
                         node: dict | None = None, graph: dict | None = None) -> str:
    step.error = err.message
    step.updated_at = utcnow()
    if err.code == SimulatorError.CONNECTION_LOST:
        # We cannot know if the action reached the server -> UNKNOWN.
        step.status = StepStatus.UNKNOWN.value
        db.commit()
        handle_disconnect(db, execution, reason=f"connection lost while sending {step.action}")
        return "disconnected"
    if err.code == SimulatorError.RESPONSE_TIMEOUT or applied_maybe:
        step.status = StepStatus.UNKNOWN.value
        journal.log(db, execution.id, f"Uncertain outcome for {step.node_key}: {err.message}", "warn")
        db.commit()
        return "unknown_outcome"
    if err.code == SimulatorError.POPUP_BLOCKING:
        # The simulator rejected it synchronously: provably NOT applied.
        step.status = StepStatus.PENDING.value
        db.commit()
        return "blocked_by_popup"
    if err.code in (SimulatorError.APP_CRASHED, SimulatorError.APP_FROZEN):
        # Crashed while answering: the action MAY have been applied -> UNKNOWN (reconciled).
        # Frozen: the app ignored the tap -> provably not applied -> PENDING.
        step.status = StepStatus.UNKNOWN.value if err.code == SimulatorError.APP_CRASHED else StepStatus.PENDING.value
        db.commit()
        return recover_game_app(db, execution, "The game app froze (no response to input)"
                                if err.code == SimulatorError.APP_FROZEN else f"The game app crashed ({err.message})")
    if err.code == SimulatorError.MAINTENANCE:
        return _wait_for_maintenance(db, execution, step, err)
    if err.code == SimulatorError.SESSION_UNKNOWN:
        step.status = StepStatus.UNKNOWN.value
        db.commit()
        reconcile(db, execution, trigger="session_unknown", scope=RecoveryScope.GAME_SESSION.value)
        return "paused_unknown"
    # INVALID_STATE: the simulator rejected it synchronously -> provably NOT applied.
    step.status = StepStatus.FAILED.value
    db.commit()
    reason = f"simulator rejected {step.action}: {err.message}"
    if node is not None and graph is not None:
        return handle_safe_failure(db, execution, step, node, graph, reason, _pause)
    return _pause(db, execution, step, reason)


MAX_MAINTENANCE_TRIES = 8  # default; the live value is settings.max_maintenance_tries


def _wait_for_maintenance(db: Session, execution: WorkflowExecution, step: ExecutionStep,
                          err: SimulatorError) -> str:
    """
    Automation for server maintenance. The server refused the request, so it was
    provably NOT applied. Instead of pausing, put the step back to PENDING and
    retry automatically with exponential back-off (1, 2, 4, 8 ticks...). After
    MAX_MAINTENANCE_TRIES the workflow pauses and asks a person.
    """
    tries = execution.context.get("maintenance_tries", 0) + 1
    step.status = StepStatus.PENDING.value
    step.error = err.message
    if tries > settings.max_maintenance_tries:
        db.commit()
        return _pause(db, execution, step, f"Server still in maintenance after {settings.max_maintenance_tries} automatic retries")
    backoff = min(2 ** (tries - 1), 8)
    execution.set_context(maintenance_tries=tries, maintenance_wait=backoff)
    if tries == 1:
        journal.add_recovery_event(
            db, execution, scope=RecoveryScope.GAME_SESSION.value, trigger="server_maintenance",
            decision="WAIT",
            reason=(f"Server maintenance refused '{step.action}'. Nothing was applied, so RaidOS waits and "
                    "retries by itself with growing pauses (1, 2, 4, 8 ticks) instead of stopping."),
            journal_state={"step": journal.step_summary(step), "raid": execution.current_raid},
            observed_state={"display_state": "SERVER_MAINTENANCE", "maintenance": True},
        )
    journal.log(db, execution.id, f"⏳ Maintenance: retry #{tries} for {step.node_key} in {backoff} tick(s)", "warn")
    db.commit()
    return "waiting_maintenance"


def run_until_idle(db: Session, execution_id: str, max_steps: int = 2000) -> str:
    """Helper for tests and chaos replays: run steps until the execution stops moving."""
    outcome = ""
    for _ in range(max_steps):
        outcome = run_step(db, execution_id)
        ex = db.get(WorkflowExecution, execution_id)
        if ex.status != ExecutionStatus.RUNNING.value:
            return outcome
    return outcome


def recovery_status_label(session: RaidSession | None) -> str:
    return session.recovery_status if session else RecoveryStatus.NONE.value
