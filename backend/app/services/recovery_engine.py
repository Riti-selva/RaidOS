"""
Recovery Engine - the decision rules.

This module is deliberately a PURE function (no database, no simulator) so it
is easy to read and easy to test. The reconciliation engine collects the facts
and passes them in; this module only decides.

The golden rule: never assume. A STARTED step after a crash may or may not have
happened. We only retry when the simulator *proves* it did not happen, and we
only mark complete when the simulator *proves* it did.
"""
from __future__ import annotations

from dataclasses import dataclass

from app.core.enums import Decision, RetryPolicy, SessionStatus, StepStatus

IN_FLIGHT = {StepStatus.STARTED.value, StepStatus.COMPLETED.value, StepStatus.UNKNOWN.value}


@dataclass
class ReconciliationFacts:
    """Everything the decision needs - the three sources of truth, flattened."""
    # 1. Intended workflow state (from the step contract)
    node_type: str | None
    has_simulator_action: bool
    retry_policy: str
    # 2. Execution journal (what RaidOS recorded)
    journal_status: str | None          # None = no step in the journal yet
    attempts: int
    verify_attempts: int
    # 3. Observed simulator state (what is true right now)
    session_status: str                 # ACTIVE / ENDED / NONE / UNKNOWN
    evidence_found: bool                # simulator has an event for our key
    verification_ok: bool               # verification rule passes on observation
    precondition_ok: bool               # action could be sent right now
    response_pending: bool              # simulator says an answer is still in flight
    # Limits
    max_attempts: int = 3
    max_verify_attempts: int = 3


@dataclass
class RecoveryDecision:
    decision: Decision
    reason: str
    action_will_repeat: bool = False   # True only for RETRY of an action


def decide(f: ReconciliationFacts) -> RecoveryDecision:
    # Rule 0: if the simulator cannot even tell us the session state, we know
    # nothing. Stop and ask a human. Never start a new raid blindly.
    if f.session_status == SessionStatus.UNKNOWN.value:
        return RecoveryDecision(Decision.PAUSE, "Simulator session status is UNKNOWN - manual verification required")

    status = f.journal_status

    # Rule 1: nothing in the journal, or the last step is fully verified.
    if status is None or status == StepStatus.VERIFIED.value:
        if status == StepStatus.VERIFIED.value and f.has_simulator_action and not f.evidence_found:
            # Journal claims success but the simulator has no record of it.
            return RecoveryDecision(
                Decision.PAUSE,
                "CONFLICT: journal says VERIFIED but simulator has no event for this idempotency key",
            )
        return RecoveryDecision(Decision.RESUME, "Last journal step is verified - safe to continue")

    # Rule 2: PENDING means the action was never sent (we persist STARTED first).
    if status == StepStatus.PENDING.value:
        return RecoveryDecision(Decision.RESUME, "Step was PENDING - no action was sent, continue normally")

    # Rule 3: steps without a simulator action (read-only / logic) are safe to redo.
    if not f.has_simulator_action:
        return RecoveryDecision(Decision.RESUME, "Read-only/logic step - safe to re-evaluate")

    # Rule 4: a FAILED step (proven not applied) may be retried within limits.
    if status == StepStatus.FAILED.value:
        if f.retry_policy == RetryPolicy.MANUAL.value or f.attempts >= f.max_attempts:
            return RecoveryDecision(Decision.PAUSE, "Step FAILED and may not be retried automatically")
        return RecoveryDecision(Decision.RETRY, "Step FAILED (proven not applied) - retrying", True)

    # From here the step is IN FLIGHT: STARTED / COMPLETED / UNKNOWN.
    # Rule 5: the simulator says the answer is still on its way -> look again.
    if f.response_pending:
        if f.verify_attempts >= f.max_verify_attempts:
            return RecoveryDecision(Decision.PAUSE, "Response still pending after max verification attempts")
        return RecoveryDecision(Decision.VERIFY, "Simulator response still pending - gathering more evidence")

    # Rule 6: the simulator has a record of our idempotency key -> it happened.
    if f.evidence_found:
        if f.verification_ok:
            return RecoveryDecision(
                Decision.COMPLETE, "Evidence found and expected outcome verified - marking complete WITHOUT re-sending"
            )
        if f.verify_attempts < f.max_verify_attempts and f.session_status == SessionStatus.ACTIVE.value:
            return RecoveryDecision(Decision.VERIFY, "Evidence found but outcome not yet observable - re-observing")
        return RecoveryDecision(
            Decision.PAUSE, "CONFLICT: action evidence exists but observed state contradicts expected outcome"
        )

    # Rule 7: no evidence -> the simulator confirms the action never happened.
    if status == StepStatus.COMPLETED.value:
        # We recorded a successful answer, yet the server has no record. Conflict.
        return RecoveryDecision(
            Decision.PAUSE, "CONFLICT: journal recorded a response but simulator has no matching event"
        )
    if not f.precondition_ok:
        return RecoveryDecision(
            Decision.PAUSE, "Action not applied, but simulator is no longer in the required state - unsafe to retry"
        )
    if f.retry_policy == RetryPolicy.MANUAL.value:
        return RecoveryDecision(Decision.PAUSE, "Action not applied; policy requires manual confirmation")
    if f.attempts >= f.max_attempts:
        return RecoveryDecision(Decision.PAUSE, f"Retry limit reached ({f.max_attempts}) - pausing")
    return RecoveryDecision(
        Decision.RETRY,
        "Simulator confirms the action was NOT applied and precondition still holds - safe retry with same idempotency key",
        True,
    )
