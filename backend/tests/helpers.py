"""Small helpers shared by the tests."""
from sqlalchemy import select

from app.core.enums import ExecutionStatus
from app.models import ExecutionStep, WorkflowExecution
from app.services import execution_engine as engine
from app.services import journal


def reload(db, ex_id) -> WorkflowExecution:
    ex = db.get(WorkflowExecution, ex_id)
    db.refresh(ex)
    return ex


def run_until(db, ex_id, predicate, max_steps=800):
    """Run engine steps until predicate(db, execution) is true."""
    for _ in range(max_steps):
        ex = reload(db, ex_id)
        if predicate(db, ex) or ex.status != ExecutionStatus.RUNNING.value:
            return ex
        engine.run_step(db, ex_id)
    raise AssertionError("predicate never became true")


def cursor_at(node_key, raid):
    return lambda db, ex: ex.current_node_key == node_key and ex.current_raid == raid


def latest_is(node_type, raid, status=None):
    def pred(db, ex):
        s = journal.latest_step(db, ex.id)
        return s is not None and s.node_type == node_type and s.raid_number == raid and (
            status is None or s.status == status)
    return pred


def steps(db, ex_id, node_type=None):
    q = select(ExecutionStep).where(ExecutionStep.execution_id == ex_id).order_by(ExecutionStep.seq)
    if node_type:
        q = q.where(ExecutionStep.node_type == node_type)
    return db.scalars(q).all()


def duplicate_keys(sim):
    return [k for k, c in sim.raw()["key_counts"].items() if c > 1]
