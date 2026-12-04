"""Workflow endpoints: list, create, read, update (= new version), versions."""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.enums import ACTIVE_EXECUTION_STATUSES
from app.database.db import get_db
from app.models import Workflow, WorkflowExecution, WorkflowVersion
from app.schemas import WorkflowCreate, WorkflowOut, WorkflowSaveResult, WorkflowUpdate
from app.services import workflow_engine
from app.services.proof_engine import CONTRACTS
from app.services.serializers import version_out, workflow_out

router = APIRouter(prefix="/api/workflows", tags=["workflows"])


def _get(db: Session, workflow_id: int) -> Workflow:
    wf = db.get(Workflow, workflow_id)
    if wf is None:
        raise HTTPException(404, "Workflow not found")
    return wf


@router.get("", response_model=list[WorkflowOut])
def list_workflows(db: Session = Depends(get_db)):
    rows = db.scalars(select(Workflow).order_by(Workflow.is_sample.desc(), Workflow.id)).all()
    return [workflow_out(w, db) for w in rows]


@router.get("/node-types")
def node_types():
    """Step contracts of every node type (used by the builder's info panel)."""
    return [{"node_type": c.node_type, "action": c.action or None, "precondition": c.precondition,
             "expected_result": c.expected_result, "verification_rule": c.verification_rule,
             "retry_policy": c.retry_policy.value} for c in CONTRACTS.values()]


@router.get("/templates")
def templates():
    """Ready-made workflows (shown as cards on the Workflows page)."""
    return [{"key": k, "name": t["name"], "emoji": t["emoji"], "description": t["description"],
             "raids": t["args"].get("raids", 10)} for k, t in workflow_engine.TEMPLATES.items()]


@router.post("/from-template/{key}", response_model=WorkflowSaveResult, status_code=201)
def from_template(key: str, db: Session = Depends(get_db)):
    t = workflow_engine.TEMPLATES.get(key)
    if t is None:
        raise HTTPException(404, "Template not found")
    wf = workflow_engine.create_workflow(db, t["name"], t["description"], workflow_engine.template_graph(key))
    return {"workflow": workflow_out(wf, db), "version_number": 1, "message": f"Created '{t['name']}' from template"}


@router.post("", response_model=WorkflowSaveResult, status_code=201)
def create(body: WorkflowCreate, db: Session = Depends(get_db)):
    wf = workflow_engine.create_workflow(db, body.name, body.description, body.graph.model_dump())
    return {"workflow": workflow_out(wf, db), "version_number": 1, "message": "Workflow created (v1)"}


@router.get("/{workflow_id}", response_model=WorkflowOut)
def read(workflow_id: int, db: Session = Depends(get_db)):
    return workflow_out(_get(db, workflow_id), db)


@router.put("/{workflow_id}", response_model=WorkflowSaveResult)
def update(workflow_id: int, body: WorkflowUpdate, db: Session = Depends(get_db)):
    wf = _get(db, workflow_id)
    version = workflow_engine.save_new_version(db, wf, body.graph.model_dump(), body.name, body.description)
    running = db.scalars(select(WorkflowExecution).where(
        WorkflowExecution.workflow_id == wf.id,
        WorkflowExecution.status.in_(ACTIVE_EXECUTION_STATUSES))).all()
    msg = f"Saved as v{version.version_number}."
    if running:
        pinned = ", ".join(sorted({f"v{e.version_number}" for e in running}))
        msg += f" {len(running)} running execution(s) stay pinned to {pinned} (Workflow Fixate)."
    return {"workflow": workflow_out(wf, db), "version_number": version.version_number, "message": msg}


@router.get("/{workflow_id}/versions")
def versions(workflow_id: int, db: Session = Depends(get_db)):
    _get(db, workflow_id)
    rows = db.scalars(select(WorkflowVersion).where(WorkflowVersion.workflow_id == workflow_id)
                      .order_by(WorkflowVersion.version_number.desc())).all()
    return [version_out(v) for v in rows]
