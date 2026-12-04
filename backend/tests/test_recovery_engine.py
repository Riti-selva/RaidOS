"""Unit tests for the pure decision rules + popup + conflicting journal."""
from app.core.enums import Decision, ExecutionStatus, StepStatus
from app.models import RecoveryEvent
from app.services import execution_engine as engine
from app.services import journal
from app.services.reconciliation_engine import reconcile
from app.services.recovery_engine import ReconciliationFacts, decide

from .helpers import cursor_at, duplicate_keys, latest_is, reload, run_until


def facts(**kw):
    base = dict(node_type="execute_deployment", has_simulator_action=True, retry_policy="CONFIRM_NOT_APPLIED",
                journal_status=StepStatus.STARTED.value, attempts=1, verify_attempts=0,
                session_status="ACTIVE", evidence_found=False, verification_ok=False,
                precondition_ok=True, response_pending=False)
    base.update(kw)
    return ReconciliationFacts(**base)


def test_started_with_evidence_is_complete_not_retry():
    d = decide(facts(evidence_found=True, verification_ok=True))
    assert d.decision == Decision.COMPLETE and not d.action_will_repeat


def test_started_without_evidence_retries_only_if_precondition_holds():
    assert decide(facts()).decision == Decision.RETRY
    assert decide(facts(precondition_ok=False)).decision == Decision.PAUSE


def test_unknown_session_always_pauses():
    assert decide(facts(session_status="UNKNOWN", evidence_found=True)).decision == Decision.PAUSE


def test_pending_response_means_verify():
    assert decide(facts(response_pending=True)).decision == Decision.VERIFY
    assert decide(facts(response_pending=True, verify_attempts=3)).decision == Decision.PAUSE


def test_retry_limit():
    assert decide(facts(attempts=3)).decision == Decision.PAUSE


def test_conflicts_pause():
    # journal VERIFIED but no evidence
    assert decide(facts(journal_status="VERIFIED")).decision == Decision.PAUSE
    # journal COMPLETED (got an answer) but no evidence
    assert decide(facts(journal_status="COMPLETED")).decision == Decision.PAUSE
    # evidence exists but observation contradicts it
    assert decide(facts(evidence_found=True, verification_ok=False, verify_attempts=3)).decision == Decision.PAUSE


def test_pending_and_verified_resume():
    assert decide(facts(journal_status="PENDING")).decision == Decision.RESUME
    assert decide(facts(journal_status="VERIFIED", evidence_found=True)).decision == Decision.RESUME


def test_unexpected_popup_is_dismissed_and_nothing_repeated(db, workflow, sim):
    ex = engine.start_execution(db, workflow.id)
    run_until(db, ex.id, cursor_at("search", 2))
    sim.inject_popup("Buy gems!")
    assert engine.run_step(db, ex.id) == "popup_dismissed"
    assert sim.peek()["popup"] is None
    engine.run_until_idle(db, ex.id)
    assert reload(db, ex.id).status == ExecutionStatus.COMPLETED.value
    assert duplicate_keys(sim) == []
    assert db.query(RecoveryEvent).filter_by(execution_id=ex.id, trigger="unexpected_popup").count() == 1


def test_conflicting_journal_and_simulator_pause_safely(db, workflow, sim):
    ex = engine.start_execution(db, workflow.id)
    run_until(db, ex.id, latest_is("execute_deployment", 2, StepStatus.VERIFIED.value))
    step = journal.latest_step(db, ex.id)
    step.idempotency_key = "forged-" + step.idempotency_key  # corrupt the journal
    db.commit()
    deploys = sim.raw()["deploy_count"]
    result = reconcile(db, reload(db, ex.id), trigger="backend_restart")
    assert result.decision == Decision.PAUSE
    assert "CONFLICT" in result.reason
    for _ in range(5):
        engine.run_step(db, ex.id)
    assert reload(db, ex.id).status == ExecutionStatus.PAUSED.value
    assert sim.raw()["deploy_count"] == deploys
