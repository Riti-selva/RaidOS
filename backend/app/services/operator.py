"""
Operator tools: things a PERSON does to a run, all journaled.

  * Saga rollback        - undo the supported completed actions of the current raid
  * Human-in-the-loop    - answer "did that action really happen?" when RaidOS can't tell
  * Live modification    - change supported parameters of a RUNNING run

Saga rollback
-------------
Each compensable action has a compensating action. Compensations run in
REVERSE order, each with its own idempotency key ("saga:<original key>"), so a
rollback interrupted by a crash can be re-run without refunding twice.

    action               compensation                   note
    -------------------  -----------------------------  -------------------------
    manage_resources     refund_resources               gold/gems given back
    search_match         leave_match                    only if still on that base
    execute_deployment   (none)                         a battle cannot be undone
    train/collect/home   (not needed)                   no harmful side effect
"""
from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.enums import Decision, ExecutionStatus, RecoveryScope, SimState, StepStatus
from app.models import ExecutionStep, WorkflowExecution, utcnow
from app.services import journal
from app.services.simulator import Simulator, SimulatorError
from app.services.step_effects import finalize_verified_step

COMPENSATION = {"manage_resources": "refund_resources", "search_match": "leave_match"}
NOT_UNDOABLE = {"execute_deployment": "a battle that started cannot be undone"}

IN_FLIGHT = {StepStatus.STARTED.value, StepStatus.COMPLETED.value, StepStatus.UNKNOWN.value}


# ---------------------------------------------------------------- Saga rollback
def rollback(db: Session, execution: WorkflowExecution) -> dict:
    if execution.status in (ExecutionStatus.RUNNING.value, ExecutionStatus.RECOVERING.value):
        raise ValueError("Pause the run first, then roll back")
    sim = Simulator(execution.sim_id)
    steps = db.scalars(select(ExecutionStep).where(
        ExecutionStep.execution_id == execution.id, ExecutionStep.raid_number == execution.current_raid,
        ExecutionStep.status == StepStatus.VERIFIED.value).order_by(ExecutionStep.seq.desc())).all()

    undone, kept, skipped = [], [], []
    for s in steps:
        comp = COMPENSATION.get(s.node_type)
        if s.node_type in NOT_UNDOABLE:
            kept.append(f"{s.node_key}: {NOT_UNDOABLE[s.node_type]}")
            continue
        if comp is None:
            continue
        key = f"saga:{s.idempotency_key}"
        try:
            if sim.find_evidence(key) is not None:           # already compensated (rollback re-run)
                skipped.append(f"{s.node_key}: already undone")
                continue
            if comp == "leave_match" and sim.observe()["state"] != SimState.MATCH_FOUND.value:
                skipped.append(f"{s.node_key}: that base is no longer on screen")
                continue
            params = {}
            if comp == "refund_resources":
                res = (s.response or {}).get("result") or ((s.evidence or {}).get("simulator_event") or {}).get("result") or {}
                params = {"spent_gold": res.get("spent_gold", 0), "spent_gems": res.get("spent_gems", 0)}
            sim.perform(comp, key, params)
            undone.append(f"{s.node_key}: {comp.replace('_', ' ')}" + (f" (+{params.get('spent_gold', 0):,} gold)" if params else ""))
        except SimulatorError as err:
            execution.status = ExecutionStatus.PAUSED.value
            execution.pause_reason = f"Rollback interrupted ({err.message}). Run it again: finished undo steps are not repeated."
            journal.log(db, execution.id, execution.pause_reason, "error")
            db.commit()
            return {"ok": False, "undone": undone, "kept": kept, "skipped": skipped, "reason": execution.pause_reason}

    execution.status = ExecutionStatus.STOPPED.value
    execution.ended_at = utcnow()
    execution.pause_reason = "Rolled back by operator"
    execution.manual_verification_required = False
    summary = (f"Undid {len(undone)} action(s) of raid {execution.current_raid}"
               + (f"; kept {len(kept)} that cannot be undone" if kept else "") + ".")
    journal.add_recovery_event(
        db, execution, scope=RecoveryScope.WORKFLOW.value, trigger="operator_rollback",
        decision=Decision.ROLLBACK.value, reason=summary,
        journal_state={"undone": undone, "kept": kept, "skipped": skipped}, observed_state=None)
    db.commit()
    return {"ok": True, "undone": undone, "kept": kept, "skipped": skipped, "reason": summary}


# ---------------------------------------------------------------- human in the loop
def decide(db: Session, execution: WorkflowExecution, choice: str) -> dict:
    """
    confirm_done     - the person checked the game: the uncertain action DID happen
    confirm_not_done - it did NOT happen: send it once more (same idempotency key)
    cancel           - stop the run
    rollback         - stop and undo what can be undone
    """
    if choice == "rollback":
        return rollback(db, execution)
    if choice == "cancel":
        execution.status = ExecutionStatus.STOPPED.value
        execution.ended_at = utcnow()
        execution.pause_reason = "Cancelled by operator"
        journal.log(db, execution.id, "Operator cancelled the run", "error")
        db.commit()
        return {"ok": True, "reason": "Run cancelled"}
    if choice not in ("confirm_done", "confirm_not_done"):
        raise ValueError("choice must be confirm_done, confirm_not_done, cancel or rollback")
    if execution.status not in (ExecutionStatus.PAUSED.value, ExecutionStatus.RECOVERING.value):
        raise ValueError(f"Nothing to decide: the run is {execution.status.lower()}")

    step = journal.latest_step(db, execution.id)
    graph = journal.get_graph(db, execution)
    if step is not None and step.status in IN_FLIGHT | {StepStatus.FAILED.value}:
        if choice == "confirm_done":
            snap = Simulator(execution.sim_id).peek()
            execution.status = ExecutionStatus.RUNNING.value
            finalize_verified_step(db, execution, step, graph, snap, None,
                                   "confirmed by operator (manual verification)", commit=False)
            decision, reason = Decision.COMPLETE, f"Operator confirmed '{step.node_key}' happened: marked VERIFIED, not resent."
        else:
            if step.attempts >= settings.max_recovery_attempts + 2:
                raise ValueError("This step was already retried too often; cancel or roll back instead")
            step.status = StepStatus.PENDING.value
            step.attempts += 1
            execution.status = ExecutionStatus.RUNNING.value
            decision, reason = Decision.RETRY, f"Operator confirmed '{step.node_key}' did NOT happen: it will be sent once more with the same key."
    else:
        execution.status = ExecutionStatus.RUNNING.value
        decision, reason = Decision.RESUME, "Operator verified the game state: continuing."

    execution.pause_reason = None
    execution.manual_verification_required = False
    journal.add_recovery_event(
        db, execution, scope=RecoveryScope.WORKFLOW.value, trigger="operator_verification",
        decision=decision.value, reason=reason,
        journal_state={"step": journal.step_summary(step)}, observed_state={"source": "human"},
        action_repeated=decision == Decision.RETRY)
    db.commit()
    return {"ok": True, "decision": decision.value, "reason": reason}


# ---------------------------------------------------------------- live modification
LIVE_PARAMS = {
    "loot_threshold": (0, 5_000_000),
    "strategy": None,
    "spend_gold": (0, None),
    "total_raids": (1, None),
}
STRATEGIES = {"balanced", "funnel", "air", "ground"}


def modify(db: Session, execution: WorkflowExecution, changes: dict) -> dict:
    """
    Change supported parameters of THIS run while it runs. The pinned workflow
    version is never edited (Workflow Fixate); overrides live on the run and
    every change is journaled. Changes apply from the next step on.
    """
    if execution.status in (ExecutionStatus.COMPLETED.value, ExecutionStatus.STOPPED.value):
        raise ValueError("The run has finished")
    unknown = set(changes) - set(LIVE_PARAMS)
    if unknown:
        raise ValueError(f"cannot change {', '.join(sorted(unknown))} while running")
    overrides = dict(execution.context.get("overrides", {}))
    applied = []
    for k, v in changes.items():
        if k == "strategy":
            if v not in STRATEGIES:
                raise ValueError(f"strategy must be one of {', '.join(sorted(STRATEGIES))}")
            overrides[k] = v
        elif k == "total_raids":
            v = int(v)
            if not execution.current_raid <= v <= settings.max_raids:
                raise ValueError(f"raids must be between the current raid ({execution.current_raid}) and {settings.max_raids}")
            execution.total_raids = v
        else:
            v = int(v)
            lo, hi = LIVE_PARAMS[k]
            hi = hi if hi is not None else settings.max_resource_spend
            if not lo <= v <= hi:
                raise ValueError(f"{k} must be between {lo:,} and {hi:,}")
            overrides[k] = v
        applied.append(f"{k.replace('_', ' ')} → {v:,}" if isinstance(v, int) else f"{k} → {v}")
    history = execution.context.get("param_changes", [])
    history.append({"at": utcnow().isoformat() + "Z", "changes": changes, "raid": execution.current_raid})
    execution.set_context(overrides=overrides, param_changes=history)
    journal.log(db, execution.id, f"✏️ Live change: {', '.join(applied)} (workflow v{execution.version_number} unchanged)", "warn")
    db.commit()
    return {"ok": True, "overrides": overrides, "total_raids": execution.total_raids, "applied": applied}


def params_of(execution: WorkflowExecution) -> dict:
    return {"overrides": execution.context.get("overrides", {}), "history": execution.context.get("param_changes", []),
            "total_raids": execution.total_raids, "strategies": sorted(STRATEGIES)}

