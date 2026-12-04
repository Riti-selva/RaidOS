"""
SQLAlchemy models (database tables).

Everything that matters for recovery is stored here - never only in memory.
"""
import json
import uuid
from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.db import Base


def utcnow() -> datetime:
    """Naive UTC timestamp (SQLite has no timezone type)."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


def new_id(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:12]}"


class JsonMixin:
    """Small helpers for JSON stored in Text columns."""

    @staticmethod
    def dumps(value) -> str:
        return json.dumps(value, default=str)

    @staticmethod
    def loads(value: str | None, default=None):
        if not value:
            return default
        return json.loads(value)


# ---------------------------------------------------------------- workflows
class Workflow(Base):
    __tablename__ = "workflows"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    description: Mapped[str] = mapped_column(Text, default="")
    current_version_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    is_sample: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    versions: Mapped[list["WorkflowVersion"]] = relationship(
        back_populates="workflow", order_by="WorkflowVersion.version_number"
    )


class WorkflowVersion(Base, JsonMixin):
    """An IMMUTABLE snapshot of a workflow graph. Executions pin to one."""
    __tablename__ = "workflow_versions"
    __table_args__ = (UniqueConstraint("workflow_id", "version_number"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    workflow_id: Mapped[int] = mapped_column(ForeignKey("workflows.id"))
    version_number: Mapped[int] = mapped_column(Integer)
    graph_json: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    workflow: Mapped[Workflow] = relationship(back_populates="versions")
    nodes: Mapped[list["WorkflowNode"]] = relationship(back_populates="version")

    @property
    def graph(self) -> dict:
        return self.loads(self.graph_json, {"nodes": [], "edges": []})


class WorkflowNode(Base):
    """One node of a workflow version (denormalised for easy querying)."""
    __tablename__ = "workflow_nodes"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    version_id: Mapped[int] = mapped_column(ForeignKey("workflow_versions.id"))
    node_key: Mapped[str] = mapped_column(String(64))
    node_type: Mapped[str] = mapped_column(String(40))
    label: Mapped[str] = mapped_column(String(120), default="")
    config_json: Mapped[str] = mapped_column(Text, default="{}")
    position_x: Mapped[float] = mapped_column(default=0)
    position_y: Mapped[float] = mapped_column(default=0)

    version: Mapped[WorkflowVersion] = relationship(back_populates="nodes")


# ---------------------------------------------------------------- execution
class WorkflowExecution(Base, JsonMixin):
    __tablename__ = "workflow_executions"

    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=lambda: new_id("exec"))
    workflow_id: Mapped[int] = mapped_column(ForeignKey("workflows.id"))
    version_id: Mapped[int] = mapped_column(ForeignKey("workflow_versions.id"))
    workflow_name: Mapped[str] = mapped_column(String(120))
    version_number: Mapped[int] = mapped_column(Integer)
    sim_id: Mapped[str] = mapped_column(String(60), default="main")
    status: Mapped[str] = mapped_column(String(30), default="PENDING")
    current_node_key: Mapped[str | None] = mapped_column(String(64), nullable=True)
    current_raid: Mapped[int] = mapped_column(Integer, default=1)
    total_raids: Mapped[int] = mapped_column(Integer, default=1)
    raids_completed: Mapped[int] = mapped_column(Integer, default=0)
    raids_failed: Mapped[int] = mapped_column(Integer, default=0)
    recovery_count: Mapped[int] = mapped_column(Integer, default=0)
    step_seq: Mapped[int] = mapped_column(Integer, default=0)
    search_count: Mapped[int] = mapped_column(Integer, default=0)
    context_json: Mapped[str] = mapped_column(Text, default="{}")
    pause_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    manual_verification_required: Mapped[bool] = mapped_column(Boolean, default=False)
    # Deterministic fault injection hook used by the Chaos Lab.
    fault_injection: Mapped[str | None] = mapped_column(String(60), nullable=True)
    is_chaos: Mapped[bool] = mapped_column(Boolean, default=False)
    # Worker safety: only the holder of the newest fencing token may act on this run.
    fence_token: Mapped[int] = mapped_column(Integer, default=0)
    lease_owner: Mapped[str | None] = mapped_column(String(40), nullable=True)
    lease_until: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    started_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    @property
    def context(self) -> dict:
        return self.loads(self.context_json, {})

    def set_context(self, **values) -> None:
        ctx = self.context
        ctx.update(values)
        self.context_json = self.dumps(ctx)


class ExecutionStep(Base, JsonMixin):
    """One proof-carrying journal entry."""
    __tablename__ = "execution_steps"

    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=lambda: new_id("step"))
    execution_id: Mapped[str] = mapped_column(ForeignKey("workflow_executions.id"), index=True)
    seq: Mapped[int] = mapped_column(Integer)
    raid_number: Mapped[int] = mapped_column(Integer)
    node_key: Mapped[str] = mapped_column(String(64))
    node_type: Mapped[str] = mapped_column(String(40))
    action: Mapped[str] = mapped_column(String(60))
    precondition: Mapped[str] = mapped_column(Text, default="")
    expected_result: Mapped[str] = mapped_column(Text, default="")
    verification_rule: Mapped[str] = mapped_column(Text, default="")
    retry_policy: Mapped[str] = mapped_column(String(30), default="SAFE")
    status: Mapped[str] = mapped_column(String(20), default="PENDING")
    # Idempotency key: identifies the LOGICAL action. The simulator records it,
    # which lets us prove later whether the action happened.
    idempotency_key: Mapped[str] = mapped_column(String(120), unique=True)
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    verify_attempts: Mapped[int] = mapped_column(Integer, default=0)
    evidence_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    response_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    started_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    verified_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    @property
    def evidence(self):
        return self.loads(self.evidence_json)

    @property
    def response(self):
        return self.loads(self.response_json)


class ExecutionLog(Base):
    __tablename__ = "execution_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    execution_id: Mapped[str] = mapped_column(String(40), index=True)
    level: Mapped[str] = mapped_column(String(10), default="info")
    message: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


# ---------------------------------------------------------------- sessions & recovery
class RaidSession(Base):
    """Session Continuity record for one execution."""
    __tablename__ = "raid_sessions"

    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=lambda: new_id("sess"))
    execution_id: Mapped[str] = mapped_column(ForeignKey("workflow_executions.id"), unique=True)
    workflow_id: Mapped[int] = mapped_column(Integer)
    raid_id: Mapped[str | None] = mapped_column(String(40), nullable=True)
    last_confirmed_state: Mapped[str] = mapped_column(String(40), default="HOME")
    connection_status: Mapped[str] = mapped_column(String(20), default="CONNECTED")
    session_status: Mapped[str] = mapped_column(String(20), default="NONE")
    last_observation_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    recovery_status: Mapped[str] = mapped_column(String(40), default="NONE")
    recovery_decision: Mapped[str | None] = mapped_column(String(20), nullable=True)
    disconnected_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    reconnected_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class RecoveryEvent(Base, JsonMixin):
    __tablename__ = "recovery_events"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    execution_id: Mapped[str] = mapped_column(String(40), index=True)
    session_id: Mapped[str | None] = mapped_column(String(40), nullable=True)
    scope: Mapped[str] = mapped_column(String(20))  # WORKFLOW or GAME_SESSION
    trigger: Mapped[str] = mapped_column(String(60))
    decision: Mapped[str] = mapped_column(String(20))
    reason: Mapped[str] = mapped_column(Text)
    journal_state_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    observed_state_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    action_repeated: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class SimulatorState(Base):
    """Persisted state of a mock game server (survives backend restarts)."""
    __tablename__ = "simulator_states"

    id: Mapped[str] = mapped_column(String(60), primary_key=True)
    data_json: Mapped[str] = mapped_column(Text)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class ChaosTest(Base, JsonMixin):
    __tablename__ = "chaos_tests"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    chaos_type: Mapped[str] = mapped_column(String(40))
    mode: Mapped[str] = mapped_column(String(20), default="replay")  # replay | live
    execution_id: Mapped[str | None] = mapped_column(String(40), nullable=True)
    passed: Mapped[bool] = mapped_column(Boolean, default=False)
    report_json: Mapped[str] = mapped_column(Text, default="{}")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    @property
    def report(self) -> dict:
        return self.loads(self.report_json, {})


class Schedule(Base):
    """Autopilot: run a workflow by itself now, at a time, or every N minutes."""
    __tablename__ = "schedules"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    workflow_id: Mapped[int] = mapped_column(ForeignKey("workflows.id"))
    mode: Mapped[str] = mapped_column(String(10), default="every")   # once | every
    interval_minutes: Mapped[int] = mapped_column(Integer, default=30)
    sessions_total: Mapped[int] = mapped_column(Integer, default=3)
    sessions_done: Mapped[int] = mapped_column(Integer, default=0)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    next_run_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    last_run_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    last_execution_id: Mapped[str | None] = mapped_column(String(40), nullable=True)
    last_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class AppSetting(Base):
    """User options changed in the Settings page (survive restarts)."""
    __tablename__ = "app_settings"

    key: Mapped[str] = mapped_column(String(60), primary_key=True)
    value_json: Mapped[str] = mapped_column(Text)


class CompanionSession(Base, JsonMixin):
    """Real Game Companion: a player plays a REAL game by hand; RaidOS keeps the journal."""
    __tablename__ = "companion_sessions"

    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=lambda: new_id("comp"))
    game: Mapped[str] = mapped_column(String(80))
    raids_planned: Mapped[int] = mapped_column(Integer, default=5)
    battle_minutes: Mapped[int] = mapped_column(Integer, default=3)
    status: Mapped[str] = mapped_column(String(20), default="ACTIVE")   # ACTIVE | ENDED
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class CompanionEvent(Base, JsonMixin):
    __tablename__ = "companion_events"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    session_id: Mapped[str] = mapped_column(ForeignKey("companion_sessions.id"), index=True)
    kind: Mapped[str] = mapped_column(String(30))
    data_json: Mapped[str] = mapped_column(Text, default="{}")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    @property
    def data(self) -> dict:
        return self.loads(self.data_json, {})


class Checkpoint(Base, JsonMixin):
    """
    Persistent checkpoint: a verified save point written at the end of every
    raid, in the SAME transaction as the step that finished it. After a crash
    the journal must never be behind its newest checkpoint; if it is, the
    journal is inconsistent and RaidOS pauses instead of guessing.
    """
    __tablename__ = "checkpoints"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    execution_id: Mapped[str] = mapped_column(ForeignKey("workflow_executions.id"), index=True)
    raid_number: Mapped[int] = mapped_column(Integer)
    step_seq: Mapped[int] = mapped_column(Integer)
    raids_completed: Mapped[int] = mapped_column(Integer)
    data_json: Mapped[str] = mapped_column(Text, default="{}")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    @property
    def data(self) -> dict:
        return self.loads(self.data_json, {})


class AuditLog(Base, JsonMixin):
    """Who did what, when: every operator action and every automatic safety action."""
    __tablename__ = "audit_log"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    actor: Mapped[str] = mapped_column(String(20))        # operator | system | autopilot
    action: Mapped[str] = mapped_column(String(80))
    target: Mapped[str | None] = mapped_column(String(80), nullable=True)
    outcome: Mapped[str] = mapped_column(String(20), default="ok")
    detail_json: Mapped[str] = mapped_column(Text, default="{}")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, index=True)

    @property
    def detail(self) -> dict:
        return self.loads(self.detail_json, {})
