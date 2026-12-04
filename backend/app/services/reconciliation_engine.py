"""
Dual-State Reconciliation.

Collects the three sources of truth -
  1. INTENDED state  : the step contract of the current workflow node
  2. JOURNAL state   : the latest step RaidOS recorded in SQLite
  3. OBSERVED state  : a fresh observation of the simulator + the evidence
                       recorded for the step's idempotency key
- asks the recovery engine for a decision, records a RecoveryEvent, and then
applies the decision to the journal inside one transaction.
"""
from __future__ import annotations

from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.enums import (Decision, ExecutionStatus, RecoveryScope, RecoveryStatus,
                            SessionStatus, StepStatus)
from app.models import WorkflowExecution, utcnow
from app.services import journal
from app.services.proof_engine import get_contract, precondition_met, verify
from app.services.recovery_engine import ReconciliationFacts, RecoveryDecision, decide
from app.services.simulator import Simulator, SimulatorError
from app.services.step_effects import finalize_verified_step

OBSERVE_ONLY = "observe_only"


def gather_facts(db: Session, execution: WorkflowExecution, sim: Simulator):
    """Return (facts, step, snapshot, evidence). Raises SimulatorError if offline."""
    step = journal.latest_step(db, execution.id)
    snapshot = sim.observe()  # raises CONNECTION_LOST when offline

    evidence = None
    session_status = snapshot["session_status"]
    if step is not None and session_status != SessionStatus.UNKNOWN.value:
        evidence = sim.find_evidence(step.idempotency_key)

    node_type = step.node_type if step else None
    contract = get_contract(node_type) if node_type else None
    has_action = bool(contract and contract.is_simulator_action)
    # check_army skips its action entirely when the army is already ready
    if step is not None and step.action == OBSERVE_ONLY:
        has_action = False

    # A step closed by a Plan B reroute was proven not applied and the cursor
    # already moved on: there is nothing to recover for it.
    from app.services.fallback_engine import is_rerouted
    if is_rerouted(step):
        step, evidence, node_type, has_action = None, None, None, False

    verification_ok = False
    if step is not None and node_type:
        verification_ok, _ = verify(node_type, snapshot, evidence)

    facts = ReconciliationFacts(
        node_type=node_type,
        has_simulator_action=has_action,
        retry_policy=contract.retry_policy.value if (contract and step) else "SAFE",
        journal_status=step.status if step else None,
        attempts=step.attempts if step else 0,
        verify_attempts=step.verify_attempts if step else 0,
        session_status=session_status,
        evidence_found=evidence is not None,
        verification_ok=verification_ok,
        precondition_ok=precondition_met(contract, snapshot) if contract else True,
        response_pending=bool(snapshot.get("response_pending")),
        max_attempts=settings.max_recovery_attempts,
        max_verify_attempts=settings.max_verify_attempts,
    )
    return facts, step, snapshot, evidence


def reconcile(
    db: Session,
    execution: WorkflowExecution,
    trigger: str,
    scope: str = RecoveryScope.WORKFLOW.value,
) -> RecoveryDecision:
    sim = Simulator(execution.sim_id)
    try:
        facts, step, snapshot, evidence = gather_facts(db, execution, sim)
    except SimulatorError as err:
        if err.code == SimulatorError.CONNECTION_LOST:
            # Can't observe -> can't decide. The session manager takes over.
            from app.services.session_manager import handle_disconnect
            handle_disconnect(db, execution, reason=f"lost connection during reconciliation ({trigger})")
            return RecoveryDecision(Decision.PAUSE, "Disconnected - waiting for reconnection")
        if err.code == SimulatorError.APP_CRASHED:
            # The game app is down: the engine restarts it on its next step, then reconciles.
            execution.status = ExecutionStatus.RUNNING.value
            db.commit()
            return RecoveryDecision(Decision.RESTART, "The game app is not running - it will be restarted and re-checked")
        raise

    result = decide(facts)
    graph = journal.get_graph(db, execution)
    session = journal.get_session(db, execution.id)
    if session:
        session.last_observation_at = utcnow()

    journal.add_recovery_event(
        db, execution,
        scope=scope, trigger=trigger, decision=result.decision.value, reason=result.reason,
        journal_state={"step": journal.step_summary(step), "current_node": execution.current_node_key,
                       "raid": execution.current_raid},
        observed_state={**(journal.compact_observation(snapshot) or {}),
                        "evidence_event": (evidence or {}).get("event_id")},
        action_repeated=result.action_will_repeat,
    )

    # ---- apply the decision ------------------------------------------------
    d = result.decision
    if d == Decision.COMPLETE:
        # Proven to have happened: record proof and move on. NOTHING is re-sent.
        _, explanation = verify(step.node_type, snapshot, evidence)
        execution.status = ExecutionStatus.RUNNING.value
        finalize_verified_step(db, execution, step, graph, snapshot, evidence,
                               f"recovered: {explanation}", commit=False)
    elif d == Decision.RETRY:
        # Proven NOT to have happened: put the step back to PENDING so the
        # engine sends it again with the SAME idempotency key.
        step.status = StepStatus.PENDING.value
        step.attempts += 1
        step.error = f"retry #{step.attempts}: {result.reason}"
        step.updated_at = utcnow()
        execution.status = ExecutionStatus.RUNNING.value
    elif d == Decision.VERIFY:
        # Keep the step in flight; the engine will reconcile again next tick.
        step.verify_attempts += 1
        step.updated_at = utcnow()
        execution.status = ExecutionStatus.RUNNING.value
    elif d == Decision.RESUME:
        execution.status = ExecutionStatus.RUNNING.value
    elif d == Decision.PAUSE:
        execution.status = ExecutionStatus.PAUSED.value
        execution.pause_reason = result.reason
        execution.manual_verification_required = True
        if step and step.status in (StepStatus.STARTED.value, StepStatus.COMPLETED.value):
            step.status = StepStatus.UNKNOWN.value
        if session:
            session.recovery_status = RecoveryStatus.MANUAL_VERIFICATION_REQUIRED.value
            if facts.session_status == SessionStatus.UNKNOWN.value:
                session.session_status = SessionStatus.UNKNOWN.value

    if d != Decision.PAUSE:
        execution.pause_reason = None
        execution.manual_verification_required = False
        if session and session.recovery_status not in (RecoveryStatus.NONE.value,):
            session.recovery_status = RecoveryStatus.RECOVERED.value
    execution.updated_at = utcnow()
    db.commit()
    return result
