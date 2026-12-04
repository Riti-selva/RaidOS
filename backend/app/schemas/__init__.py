"""
Pydantic request/response schemas. Pydantic validates every incoming request,
so bad input is rejected with a clear 422 error before it reaches the engine.
"""
from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

from app.core.enums import ChaosType


# ---------------------------------------------------------------- workflows
class Position(BaseModel):
    x: float = 0
    y: float = 0


class NodeData(BaseModel):
    nodeType: str = Field(min_length=1, max_length=40)
    label: str = Field(default="", max_length=120)
    config: dict[str, Any] = Field(default_factory=dict)


class GraphNode(BaseModel):
    id: str = Field(min_length=1, max_length=64)
    type: str = "raidNode"
    position: Position = Field(default_factory=Position)
    data: NodeData


class GraphEdge(BaseModel):
    id: str = Field(min_length=1, max_length=200)
    source: str
    target: str
    sourceHandle: str | None = None
    targetHandle: str | None = None


class Graph(BaseModel):
    nodes: list[GraphNode] = Field(max_length=200)
    edges: list[GraphEdge] = Field(max_length=400)


class WorkflowCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=2000)
    graph: Graph


class WorkflowUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=2000)
    graph: Graph


class WorkflowOut(BaseModel):
    id: int
    name: str
    description: str
    is_sample: bool
    current_version_id: int | None
    version_number: int
    graph: dict[str, Any]
    node_count: int
    created_at: str | None
    updated_at: str | None


class WorkflowSaveResult(BaseModel):
    workflow: WorkflowOut
    version_number: int
    message: str


# ---------------------------------------------------------------- executions
class ExecutionStart(BaseModel):
    workflow_id: int
    reset_simulator: bool = False


class ExecutionSummary(BaseModel):
    id: str
    workflow_id: int
    workflow_name: str
    version_id: int
    version_number: int
    sim_id: str
    status: str
    current_node_key: str | None
    current_raid: int
    total_raids: int
    raids_completed: int
    raids_failed: int
    recovery_count: int
    pause_reason: str | None
    manual_verification_required: bool
    pending_confirmation: str | None
    is_chaos: bool
    raid_results: list[dict[str, Any]] = []
    started_at: str | None
    ended_at: str | None
    updated_at: str | None


class ActionResult(BaseModel):
    ok: bool = True
    message: str = ""
    decision: str | None = None
    reason: str | None = None
    data: dict[str, Any] | None = None


# ---------------------------------------------------------------- sessions
class SessionStatusUpdate(BaseModel):
    status: Literal["ACTIVE", "ENDED", "UNKNOWN"]


# ---------------------------------------------------------------- simulator
class SimulatorAction(BaseModel):
    """Manual simulator controls (testing triggers)."""
    event: Literal["network_down", "network_up", "popup", "low_loot", "delay_response", "advance_time",
                   "reject_deploy", "dry_spell", "maintenance",
                   "crash_app", "crash_after_next", "freeze_app"]


class SimulatorReset(BaseModel):
    seed: int | None = Field(default=None, ge=0, le=1_000_000)


# ---------------------------------------------------------------- chaos
class ChaosInject(BaseModel):
    chaos_type: ChaosType
    execution_id: str | None = None   # live mode when given, else replay


class ChaosReplay(BaseModel):
    chaos_type: ChaosType


class DashboardStats(BaseModel):
    total_workflows: int
    total_executions: int
    total_raids: int
    successful_raids: int
    failed_raids: int
    recovery_count: int
    chaos_tests_passed: int
    chaos_tests_total: int
    active_execution: dict[str, Any] | None
    simulator: dict[str, Any]
    system: dict[str, Any]
