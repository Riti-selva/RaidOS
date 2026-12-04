"""
Game Application Crash Recovery.

The game APP (the client on the device) can crash or freeze while the game
SERVER keeps going. RaidOS handles it like this:

  1. Detect   - the app does not answer (crashed) or ignores input (frozen).
  2. Restart  - controlled restart of the app (a freeze is first force-closed).
  3. Verify   - never trust that nothing happened: reconcile the journal with
                what the restarted app actually shows (the battle may still be
                running on the server, may have ended, or the found base may
                be gone).
  4. Give up safely - after `max_app_restarts` failed restarts, pause and ask
                a person (manual intervention).

A step that was in flight when the app crashed is marked UNKNOWN; reconcile
decides COMPLETE (it happened, never resent) or RETRY (proven not applied).
"""
from __future__ import annotations

from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.enums import Decision, ExecutionStatus, RecoveryScope, StepStatus
from app.models import WorkflowExecution, utcnow
from app.services import journal
from app.services.simulator import Simulator, SimulatorError


def recover_game_app(db: Session, execution: WorkflowExecution, why: str) -> str:
    from app.services.reconciliation_engine import reconcile  # avoid import cycle
    sim = Simulator(execution.sim_id)
    tries = execution.context.get("app_restart_tries", 0) + 1
    step = journal.latest_step(db, execution.id)
    if step is not None and step.status == StepStatus.STARTED.value:
        step.status = StepStatus.UNKNOWN.value      # the app died while this step was in flight

    if tries > settings.max_app_restarts:
        execution.status = ExecutionStatus.PAUSED.value
        execution.pause_reason = (f"The game app could not be restarted after {settings.max_app_restarts} tries. "
                                  "Please restart the game by hand, then resume. Nothing will be sent until then.")
        execution.manual_verification_required = True
        execution.set_context(app_restart_tries=0)
        journal.add_recovery_event(
            db, execution, scope=RecoveryScope.GAME_SESSION.value, trigger="game_restart_failed",
            decision=Decision.PAUSE.value, reason=execution.pause_reason,
            journal_state={"step": journal.step_summary(step)}, observed_state={"display_state": "GAME_CRASHED"})
        db.commit()
        return "paused_game_down"

    execution.set_context(app_restart_tries=tries)
    journal.add_recovery_event(
        db, execution, scope=RecoveryScope.GAME_SESSION.value,
        trigger="game_freeze" if "froze" in why or "frozen" in why else "game_crash",
        decision=Decision.RESTART.value,
        reason=(f"{why}. Controlled restart of the game app (try {tries}/{settings.max_app_restarts}); "
                "the real game state is verified before any further action."),
        journal_state={"step": journal.step_summary(step), "raid": execution.current_raid},
        observed_state={"display_state": "GAME_FROZEN" if "froz" in why else "GAME_CRASHED"},
    )
    db.commit()
    from app.services import audit
    audit.record("system", "game_app_restart", execution.id, attempt=tries, reason=why)
    try:
        snap = sim.restart_app()
    except SimulatorError as err:
        journal.log(db, execution.id, f"Game app restart failed: {err.message}. Retrying.", "warn")
        db.commit()
        return "game_restart_failed"

    journal.log(db, execution.id,
                f"🔄 Game app restarted ({snap['display_state']}, battle {snap.get('battle_id') or 'none'}). Verifying…", "success")
    execution.set_context(app_restart_tries=0)
    execution.updated_at = utcnow()
    db.commit()
    result = reconcile(db, execution, trigger="game_restart", scope=RecoveryScope.WORKFLOW.value)
    return f"game_restarted:{result.decision.value}"
