"""
Turn database rows into plain dictionaries for the API and WebSocket.
"""
from __future__ import annotations

from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.enums import StepStatus
from app.models import (ExecutionLog, ExecutionStep, RaidSession, RecoveryEvent, Workflow,
                        WorkflowExecution, WorkflowVersion)
from app.services import journal
from app.services.simulator import Simulator
from app.services.workflow_engine import find_node, node_type_of


def iso(value: datetime | None) -> str | None:
    return value.isoformat() + "Z" if value else None


def workflow_out(wf: Workflow, db: Session) -> dict:
    version = db.get(WorkflowVersion, wf.current_version_id) if wf.current_version_id else None
    graph = version.graph if version else {"nodes": [], "edges": []}
    return {
        "id": wf.id, "name": wf.name, "description": wf.description, "is_sample": wf.is_sample,
        "current_version_id": wf.current_version_id,
        "version_number": version.version_number if version else 0,
        "graph": graph, "node_count": len(graph.get("nodes", [])),
        "created_at": iso(wf.created_at), "updated_at": iso(wf.updated_at),
    }


def version_out(v: WorkflowVersion) -> dict:
    g = v.graph
    return {"id": v.id, "workflow_id": v.workflow_id, "version_number": v.version_number,
            "node_count": len(g.get("nodes", [])), "edge_count": len(g.get("edges", [])),
            "graph": g, "created_at": iso(v.created_at)}


def step_out(s: ExecutionStep) -> dict:
    return {
        "step_id": s.id, "seq": s.seq, "raid_number": s.raid_number, "node_key": s.node_key,
        "node_type": s.node_type, "action": s.action, "precondition": s.precondition,
        "expected_result": s.expected_result, "verification_rule": s.verification_rule,
        "retry_policy": s.retry_policy, "status": s.status, "idempotency_key": s.idempotency_key,
        "attempts": s.attempts, "verify_attempts": s.verify_attempts, "evidence": s.evidence,
        "response": s.response, "error": s.error,
        "created_at": iso(s.created_at), "started_at": iso(s.started_at),
        "completed_at": iso(s.completed_at), "verified_at": iso(s.verified_at),
        "timestamp": iso(s.verified_at or s.completed_at or s.started_at or s.created_at),
    }


def session_out(s: RaidSession | None) -> dict | None:
    if s is None:
        return None
    return {
        "session_id": s.id, "execution_id": s.execution_id, "workflow_id": s.workflow_id,
        "raid_id": s.raid_id, "last_confirmed_state": s.last_confirmed_state,
        "connection_status": s.connection_status, "session_status": s.session_status,
        "last_observation_at": iso(s.last_observation_at), "recovery_status": s.recovery_status,
        "recovery_decision": s.recovery_decision, "disconnected_at": iso(s.disconnected_at),
        "reconnected_at": iso(s.reconnected_at),
    }


def recovery_out(e: RecoveryEvent) -> dict:
    return {
        "id": e.id, "execution_id": e.execution_id, "session_id": e.session_id, "scope": e.scope,
        "trigger": e.trigger, "decision": e.decision, "reason": e.reason,
        "journal_state": e.loads(e.journal_state_json), "observed_state": e.loads(e.observed_state_json),
        "action_repeated": e.action_repeated, "created_at": iso(e.created_at),
    }


def execution_summary(ex: WorkflowExecution) -> dict:
    return {
        "id": ex.id, "workflow_id": ex.workflow_id, "workflow_name": ex.workflow_name,
        "version_id": ex.version_id, "version_number": ex.version_number, "sim_id": ex.sim_id,
        "status": ex.status, "current_node_key": ex.current_node_key, "current_raid": ex.current_raid,
        "total_raids": ex.total_raids, "raids_completed": ex.raids_completed,
        "raids_failed": ex.raids_failed, "recovery_count": ex.recovery_count,
        "pause_reason": ex.pause_reason, "manual_verification_required": ex.manual_verification_required,
        "pending_confirmation": ex.context.get("pending_confirmation"), "is_chaos": ex.is_chaos,
        "raid_results": ex.context.get("raid_results", []),
        "started_at": iso(ex.started_at), "ended_at": iso(ex.ended_at), "updated_at": iso(ex.updated_at),
    }


def execution_detail(db: Session, ex: WorkflowExecution, log_limit: int = 80) -> dict:
    """Full live snapshot: summary + steps + session + simulator + logs."""
    steps = db.scalars(select(ExecutionStep).where(ExecutionStep.execution_id == ex.id)
                       .order_by(ExecutionStep.seq)).all()
    logs = db.scalars(select(ExecutionLog).where(ExecutionLog.execution_id == ex.id)
                      .order_by(ExecutionLog.id.desc()).limit(log_limit)).all()
    recoveries = db.scalars(select(RecoveryEvent).where(RecoveryEvent.execution_id == ex.id)
                            .order_by(RecoveryEvent.id.desc()).limit(50)).all()
    graph = journal.get_graph(db, ex)
    node = find_node(graph, ex.current_node_key)
    counts = {s.value: 0 for s in StepStatus}
    for s in steps:
        counts[s.status] = counts.get(s.status, 0) + 1
    return {
        "execution": execution_summary(ex),
        "current_node": {"key": node["id"], "type": node_type_of(node),
                         "label": node["data"].get("label")} if node else None,
        "graph": graph,
        "step_counts": counts,
        "steps": [step_out(s) for s in steps[-150:]],
        "session": session_out(journal.get_session(db, ex.id)),
        "simulator": Simulator(ex.sim_id).peek(),
        "recovery_events": [recovery_out(r) for r in recoveries],
        "logs": [{"id": l.id, "level": l.level, "message": l.message, "created_at": iso(l.created_at)}
                 for l in reversed(logs)],
    }
