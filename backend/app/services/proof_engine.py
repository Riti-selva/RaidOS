"""
Proof-Carrying Execution.

For every node type we declare a *step contract*:
  * action             - what we ask the simulator to do
  * precondition       - simulator states where the action is allowed
  * expected_result    - human readable outcome
  * verification_rule  - human readable rule + a function that checks it
  * retry_policy       - may we retry automatically?

A step is only VERIFIED when `verify()` returns True using real evidence
(the simulator event recorded for the step's idempotency key + a fresh
observation of the simulator).
"""
from __future__ import annotations

from dataclasses import dataclass, field

from app.core.enums import RetryPolicy, SimState


@dataclass(frozen=True)
class StepContract:
    node_type: str
    action: str                       # simulator action ("" = no simulator action)
    precondition_states: frozenset = field(default_factory=frozenset)
    precondition: str = ""
    expected_result: str = ""
    verification_rule: str = ""
    retry_policy: RetryPolicy = RetryPolicy.SAFE

    @property
    def is_simulator_action(self) -> bool:
        return bool(self.action)


S = SimState  # short alias

CONTRACTS: dict[str, StepContract] = {
    "start": StepContract("start", "", precondition="none", expected_result="workflow started",
                          verification_rule="always true"),
    "end": StepContract("end", "", precondition="none", expected_result="workflow finished",
                        verification_rule="always true"),
    "check_army": StepContract(
        "check_army", "train_army",
        frozenset({S.HOME.value, S.ARMY_READY.value}),
        precondition="state in {HOME, ARMY_READY}",
        expected_result="army_ready == true",
        verification_rule="observation shows army_ready (and train event if training was needed)",
        retry_policy=RetryPolicy.SAFE,
    ),
    "search_match": StepContract(
        "search_match", "search_match",
        frozenset({S.ARMY_READY.value, S.MATCH_FOUND.value}),
        precondition="state in {ARMY_READY, MATCH_FOUND} and army_ready",
        expected_result="state == MATCH_FOUND with a new base",
        verification_rule="event(key) exists AND observed base_id == event.base_id",
        retry_policy=RetryPolicy.SAFE,
    ),
    "check_loot": StepContract(
        "check_loot", "",
        frozenset({S.MATCH_FOUND.value}),
        precondition="state == MATCH_FOUND",
        expected_result="loot of current base recorded",
        verification_rule="observation contains loot for the current base",
    ),
    "condition": StepContract("condition", "", precondition="loot recorded",
                              expected_result="branch selected",
                              verification_rule="expression evaluated on recorded context"),
    "execute_deployment": StepContract(
        "execute_deployment", "deploy_troops",
        frozenset({S.MATCH_FOUND.value}),
        precondition="state == MATCH_FOUND",
        expected_result="battle started (BATTLE_ACTIVE) with a battle_id",
        verification_rule="event(key) exists AND observed battle_id == event.battle_id",
        retry_policy=RetryPolicy.CONFIRM_NOT_APPLIED,  # never deploy twice!
    ),
    "record_result": StepContract(
        "record_result", "collect_results",
        frozenset({S.BATTLE_ENDED.value}),
        precondition="state == BATTLE_ENDED (waits while BATTLE_ACTIVE)",
        expected_result="state == RESULTS and battle result recorded",
        verification_rule="event(key) exists AND observed state == RESULTS",
        retry_policy=RetryPolicy.CONFIRM_NOT_APPLIED,  # loot must not be credited twice
    ),
    "return_home": StepContract(
        "return_home", "return_home",
        frozenset({S.RESULTS.value}),
        precondition="state == RESULTS",
        expected_result="state == HOME",
        verification_rule="event(key) exists AND observed state in {HOME, ARMY_READY}",
        retry_policy=RetryPolicy.SAFE,
    ),
    "retrain_army": StepContract(
        "retrain_army", "train_army",
        frozenset({S.HOME.value, S.ARMY_READY.value}),
        precondition="state in {HOME, ARMY_READY}",
        expected_result="army_ready == true",
        verification_rule="event(key) exists AND observed army_ready",
        retry_policy=RetryPolicy.SAFE,
    ),
    "manage_resources": StepContract(
        "manage_resources", "manage_resources",
        frozenset({S.HOME.value, S.ARMY_READY.value}),
        precondition="state in {HOME, ARMY_READY}",
        expected_result="simulated resources spent within limits",
        verification_rule="event(key) exists",
        retry_policy=RetryPolicy.CONFIRM_NOT_APPLIED,
    ),
    "repeat": StepContract("repeat", "", precondition="raid finished",
                           expected_result="next raid or exit loop",
                           verification_rule="raid counter compared to repeat count"),
}

NODE_TYPES = list(CONTRACTS.keys())


def get_contract(node_type: str) -> StepContract:
    if node_type not in CONTRACTS:
        raise ValueError(f"unknown node type '{node_type}'")
    return CONTRACTS[node_type]


def precondition_met(contract: StepContract, snapshot: dict) -> bool:
    if not contract.precondition_states:
        return True
    if snapshot.get("popup"):
        return False
    return snapshot.get("state") in contract.precondition_states


def verify(node_type: str, snapshot: dict, evidence: dict | None) -> tuple[bool, str]:
    """
    Check the verification rule of a step.

    Returns (ok, explanation). `evidence` is the simulator event recorded for
    the step's idempotency key (or None if the simulator never saw that key).
    """
    state = snapshot.get("state")

    if node_type == "check_army":
        if snapshot.get("army_ready"):
            return True, "observation: army_ready == true"
        return False, "army is not ready"

    if evidence is None:
        return False, "no simulator event recorded for this idempotency key"

    result = evidence.get("result", {})
    if node_type == "search_match":
        expected_base = (result.get("loot") or {}).get("base_id")
        observed_base = (snapshot.get("loot") or {}).get("base_id")
        # The search was applied. If later steps already moved on we still accept the event.
        if state == S.MATCH_FOUND.value and observed_base == expected_base:
            return True, f"base {observed_base} observed and matches event {evidence['event_id']}"
        if state == S.MATCH_FOUND.value and observed_base != expected_base:
            return False, f"observed base {observed_base} != event base {expected_base}"
        return True, f"event {evidence['event_id']} proves search happened (state now {state})"

    if node_type == "execute_deployment":
        if snapshot.get("battle_id") == result.get("battle_id") and state in (
            S.BATTLE_ACTIVE.value, S.BATTLE_ENDED.value, S.RESULTS.value
        ):
            return True, f"battle {result.get('battle_id')} observed ({state})"
        return False, f"battle {result.get('battle_id')} not observed (state {state})"

    if node_type == "record_result":
        if state in (S.RESULTS.value, S.HOME.value, S.ARMY_READY.value):
            return True, f"results collected (event {evidence['event_id']})"
        return False, f"expected RESULTS, observed {state}"

    if node_type == "return_home":
        if state in (S.HOME.value, S.ARMY_READY.value):
            return True, f"home screen observed (event {evidence['event_id']})"
        return False, f"expected HOME, observed {state}"

    if node_type == "retrain_army":
        if snapshot.get("army_ready"):
            return True, f"army ready (event {evidence['event_id']})"
        return False, "army not ready after training event"

    if node_type == "manage_resources":
        return True, f"resource event {evidence['event_id']} recorded"

    return True, "no verification needed"
