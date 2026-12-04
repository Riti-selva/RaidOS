"""
Workflow Engine - workflows, immutable versions and graph navigation.

A workflow graph uses the same shape as React Flow:
  nodes: [{id, type: "raidNode", position: {x, y}, data: {nodeType, label, config}}]
  edges: [{id, source, target, sourceHandle?}]

Branching nodes use named handles:
  condition -> "true" / "false"
  repeat    -> "loop" / "done"

WORKFLOW FIXATE (versioning): every save creates a NEW immutable
WorkflowVersion. An execution stores the version id it started with and only
ever reads that version, so editing a workflow never changes a running raid.
"""
from __future__ import annotations

import json

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models import Workflow, WorkflowNode, WorkflowVersion, utcnow
from app.services.proof_engine import NODE_TYPES

CONDITION_FIELDS = {"loot_total", "gold", "elixir", "dark_elixir"}
OPERATORS = {">=", ">", "<=", "<", "=="}


# ---------------------------------------------------------------- sample workflow
def _node(key, node_type, label, x, y, config=None):
    return {
        "id": key,
        "type": "raidNode",
        "position": {"x": x, "y": y},
        "data": {"nodeType": node_type, "label": label, "config": config or {}},
    }


def _edge(source, target, handle=None):
    edge = {"id": f"e-{source}-{target}-{handle or 'out'}", "source": source, "target": target}
    if handle:
        edge["sourceHandle"] = handle
    return edge


def sample_graph(raids: int = 10) -> dict:
    """The 10-raid demo workflow that is available on first launch."""
    nodes = [
        _node("start", "start", "Start", 0, 160),
        _node("check_army", "check_army", "Check Army", 220, 160),
        _node("search", "search_match", "Search Match", 440, 160),
        _node("check_loot", "check_loot", "Check Loot", 660, 160),
        _node("loot_ok", "condition", "Loot ≥ 800K?", 880, 160,
              {"field": "loot_total", "operator": ">=", "value": 800000}),
        _node("deploy", "execute_deployment", "Execute Deployment", 1120, 40, {"strategy": "balanced"}),
        _node("record", "record_result", "Record Result", 1360, 40),
        _node("home", "return_home", "Return Home", 1360, 260),
        _node("retrain", "retrain_army", "Retrain Army", 1120, 380),
        _node("resources", "manage_resources", "Manage Resources", 880, 420,
              {"upgrade": "gold_storage", "spend_gold": 50000, "spend_gems": 0}),
        _node("repeat", "repeat", "Repeat x10", 660, 420, {"count": raids}),
        _node("end", "end", "End", 440, 520),
    ]
    edges = [
        _edge("start", "check_army"),
        _edge("check_army", "search"),
        _edge("search", "check_loot"),
        _edge("check_loot", "loot_ok"),
        _edge("loot_ok", "deploy", "true"),
        _edge("loot_ok", "search", "false"),  # low loot -> search again
        _edge("deploy", "record"),
        _edge("record", "home"),
        _edge("home", "retrain"),
        _edge("retrain", "resources"),
        _edge("resources", "repeat"),
        _edge("repeat", "check_army", "loop"),
        _edge("repeat", "end", "done"),
    ]
    return {"nodes": nodes, "edges": edges}


# ---------------------------------------------------------------- validation
def node_type_of(node: dict) -> str:
    return (node.get("data") or {}).get("nodeType") or node.get("type")


def node_config(node: dict) -> dict:
    return (node.get("data") or {}).get("config") or {}


def validate_graph(graph: dict) -> None:
    """Raise ValueError with a friendly message if the graph is not runnable."""
    nodes = graph.get("nodes") or []
    edges = graph.get("edges") or []
    if not nodes:
        raise ValueError("Workflow has no nodes")
    ids = [n.get("id") for n in nodes]
    if len(ids) != len(set(ids)):
        raise ValueError("Node ids must be unique")
    types = [node_type_of(n) for n in nodes]
    for t in types:
        if t not in NODE_TYPES:
            raise ValueError(f"Unknown node type '{t}'")
    if types.count("start") != 1:
        raise ValueError("Workflow needs exactly one Start node")
    if "end" not in types:
        raise ValueError("Workflow needs at least one End node")
    id_set = set(ids)
    for e in edges:
        if e.get("source") not in id_set or e.get("target") not in id_set:
            raise ValueError(f"Edge {e.get('id')} points to a missing node")
    for n in nodes:
        t, cfg = node_type_of(n), node_config(n)
        if t == "condition":
            if cfg.get("field", "loot_total") not in CONDITION_FIELDS:
                raise ValueError(f"Condition field must be one of {sorted(CONDITION_FIELDS)}")
            if cfg.get("operator", ">=") not in OPERATORS:
                raise ValueError(f"Condition operator must be one of {sorted(OPERATORS)}")
            try:
                float(cfg.get("value", 0))
            except (TypeError, ValueError):
                raise ValueError("Condition value must be a number")
        if t == "repeat":
            try:
                count = int(cfg.get("count", 1))
            except (TypeError, ValueError):
                raise ValueError("Repeat count must be a whole number")
            if not 1 <= count <= settings.max_raids:
                raise ValueError(f"Repeat count must be between 1 and {settings.max_raids} (safety limit)")
        if t == "manage_resources":
            if int(cfg.get("spend_gold", 0) or 0) < 0 or int(cfg.get("spend_gems", 0) or 0) < 0:
                raise ValueError("Resource spending cannot be negative")


# ---------------------------------------------------------------- navigation
def find_node(graph: dict, key: str | None) -> dict | None:
    for n in graph.get("nodes", []):
        if n["id"] == key:
            return n
    return None


def start_node(graph: dict) -> dict:
    for n in graph["nodes"]:
        if node_type_of(n) == "start":
            return n
    raise ValueError("no start node")


def next_node_key(graph: dict, key: str, handle: str | None = None) -> str | None:
    """Follow the outgoing edge of `key` (optionally the named handle)."""
    outgoing = [e for e in graph.get("edges", []) if e["source"] == key]
    if handle is not None:
        for e in outgoing:
            if e.get("sourceHandle") == handle:
                return e["target"]
        return None
    for e in outgoing:
        if not e.get("sourceHandle"):
            return e["target"]
    return outgoing[0]["target"] if outgoing else None


def total_raids(graph: dict) -> int:
    for n in graph["nodes"]:
        if node_type_of(n) == "repeat":
            return min(int(node_config(n).get("count", 1)), settings.max_raids)
    return 1


def evaluate_condition(config: dict, context: dict) -> tuple[bool, str]:
    field_name = config.get("field", "loot_total")
    op = config.get("operator", ">=")
    target = float(config.get("value", 0))
    loot = context.get("loot") or {}
    actual = float(loot.get("total" if field_name == "loot_total" else field_name, 0))
    result = {
        ">=": actual >= target, ">": actual > target, "<=": actual <= target,
        "<": actual < target, "==": actual == target,
    }[op]
    return result, f"{field_name} {actual:,.0f} {op} {target:,.0f} -> {result}"


# ---------------------------------------------------------------- persistence
def _store_nodes(db: Session, version: WorkflowVersion, graph: dict) -> None:
    for n in graph["nodes"]:
        db.add(WorkflowNode(
            version_id=version.id,
            node_key=n["id"],
            node_type=node_type_of(n),
            label=(n.get("data") or {}).get("label", ""),
            config_json=json.dumps(node_config(n)),
            position_x=float((n.get("position") or {}).get("x", 0)),
            position_y=float((n.get("position") or {}).get("y", 0)),
        ))


def create_workflow(db: Session, name: str, description: str, graph: dict, is_sample=False) -> Workflow:
    validate_graph(graph)
    wf = Workflow(name=name, description=description, is_sample=is_sample)
    db.add(wf)
    db.flush()
    version = WorkflowVersion(workflow_id=wf.id, version_number=1, graph_json=json.dumps(graph))
    db.add(version)
    db.flush()
    _store_nodes(db, version, graph)
    wf.current_version_id = version.id
    db.commit()
    return wf


def save_new_version(db: Session, wf: Workflow, graph: dict, name=None, description=None) -> WorkflowVersion:
    """Every edit becomes a new immutable version (old versions never change)."""
    validate_graph(graph)
    latest = db.scalar(
        select(func.max(WorkflowVersion.version_number)).where(WorkflowVersion.workflow_id == wf.id)
    ) or 0
    version = WorkflowVersion(workflow_id=wf.id, version_number=latest + 1, graph_json=json.dumps(graph))
    db.add(version)
    db.flush()
    _store_nodes(db, version, graph)
    wf.current_version_id = version.id
    if name:
        wf.name = name
    if description is not None:
        wf.description = description
    wf.updated_at = utcnow()
    db.commit()
    return version


def ensure_sample_workflow(db: Session) -> Workflow:
    existing = db.scalar(select(Workflow).where(Workflow.is_sample.is_(True)))
    if existing:
        return existing
    return create_workflow(
        db,
        "10-Raid Farming Routine",
        "Sample workflow: check army, search for a base with at least 800K loot, "
        "deploy, record the result, return home, retrain and manage resources. Repeats 10 times.",
        sample_graph(10),
        is_sample=True,
    )
