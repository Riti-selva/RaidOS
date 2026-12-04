"""
Every status / state name used by RaidOS lives here, so the backend,
the tests and the frontend all speak the same vocabulary.
"""
from enum import Enum


class StepStatus(str, Enum):
    """Proof-carrying status of one journal step."""
    PENDING = "PENDING"      # step created, nothing sent to the simulator yet
    STARTED = "STARTED"      # intent persisted, action is about to be / was sent
    COMPLETED = "COMPLETED"  # simulator answered, outcome NOT yet verified
    VERIFIED = "VERIFIED"    # expected outcome proven with evidence -> truly done
    FAILED = "FAILED"        # proven not to have worked
    UNKNOWN = "UNKNOWN"      # we cannot tell whether it happened


class ExecutionStatus(str, Enum):
    PENDING = "PENDING"
    RUNNING = "RUNNING"
    PAUSED = "PAUSED"
    WAITING_RECONNECT = "WAITING_RECONNECT"
    RECOVERING = "RECOVERING"
    COMPLETED = "COMPLETED"
    STOPPED = "STOPPED"
    FAILED = "FAILED"


ACTIVE_EXECUTION_STATUSES = {
    ExecutionStatus.RUNNING.value,
    ExecutionStatus.PAUSED.value,
    ExecutionStatus.WAITING_RECONNECT.value,
    ExecutionStatus.RECOVERING.value,
    ExecutionStatus.PENDING.value,
}


class SimState(str, Enum):
    """Screens / states of the mock raid simulator."""
    HOME = "HOME"
    ARMY_READY = "ARMY_READY"
    SEARCHING = "SEARCHING"
    MATCH_FOUND = "MATCH_FOUND"
    BATTLE_ACTIVE = "BATTLE_ACTIVE"
    BATTLE_ENDED = "BATTLE_ENDED"
    RESULTS = "RESULTS"
    CONNECTION_LOST = "CONNECTION_LOST"
    RECONNECTING = "RECONNECTING"
    SESSION_UNKNOWN = "SESSION_UNKNOWN"
    UNEXPECTED_POPUP = "UNEXPECTED_POPUP"
    SERVER_MAINTENANCE = "SERVER_MAINTENANCE"
    GAME_CRASHED = "GAME_CRASHED"
    GAME_FROZEN = "GAME_FROZEN"


class SessionStatus(str, Enum):
    """Status of the simulated *game* battle session."""
    NONE = "NONE"        # no battle in progress
    ACTIVE = "ACTIVE"
    ENDED = "ENDED"
    UNKNOWN = "UNKNOWN"


class ConnectionStatus(str, Enum):
    CONNECTED = "CONNECTED"
    DISCONNECTED = "DISCONNECTED"
    RECONNECTING = "RECONNECTING"


class RecoveryStatus(str, Enum):
    NONE = "NONE"
    WAITING_FOR_CONNECTION = "WAITING_FOR_CONNECTION"
    RECONCILING = "RECONCILING"
    RECOVERED = "RECOVERED"
    MANUAL_VERIFICATION_REQUIRED = "MANUAL_VERIFICATION_REQUIRED"


class Decision(str, Enum):
    """The five recovery decisions of the reconciliation engine."""
    RESUME = "RESUME"      # state verified, safe to continue
    VERIFY = "VERIFY"      # need more evidence, observe again (no action)
    RETRY = "RETRY"        # action proven NOT to have happened and safe to redo
    PAUSE = "PAUSE"        # uncertain / unsafe -> human must look
    COMPLETE = "COMPLETE"  # expected outcome already happened -> mark verified
    REROUTE = "REROUTE"    # proven not applied -> take the node's Plan B instead of stopping
    RESTART = "RESTART"    # the game app crashed/froze: controlled restart, then verify the real state
    ROLLBACK = "ROLLBACK"  # Saga: undo supported completed actions so the run ends in a safe state
    WAIT = "WAIT"          # server busy (maintenance), nothing applied -> wait with backoff, retry by itself


class RecoveryScope(str, Enum):
    """Distinguishes recovering the RaidOS workflow from the game session."""
    WORKFLOW = "WORKFLOW"
    GAME_SESSION = "GAME_SESSION"


class RetryPolicy(str, Enum):
    SAFE = "SAFE"                  # idempotent / read-only: may retry automatically
    CONFIRM_NOT_APPLIED = "CONFIRM_NOT_APPLIED"  # retry only if proven not applied
    MANUAL = "MANUAL"              # never retry automatically


class ChaosType(str, Enum):
    NETWORK_DISCONNECT = "network_disconnect"
    BACKEND_RESTART = "backend_restart"
    WORKER_INTERRUPTION = "worker_interruption"
    DELAYED_RESPONSE = "delayed_response"
    UNEXPECTED_POPUP = "unexpected_popup"
    LOW_LOOT = "low_loot"
    UNKNOWN_STATE = "unknown_state"
    CONFLICTING_JOURNAL = "conflicting_journal"
    DEPLOY_REJECTED = "deploy_rejected"      # Plan B: match expired, find another base
    DRY_SPELL = "dry_spell"                  # adaptive loot threshold
    SERVER_MAINTENANCE = "server_maintenance"  # auto-wait with backoff
    GAME_CRASH = "game_crash"                # game app crashes right after troops are sent
    GAME_FREEZE = "game_freeze"              # game app freezes mid-battle
    # Session Continuity scenarios
    SESSION_ACTIVE = "session_active"
    SESSION_ENDED = "session_ended"
    SESSION_UNKNOWN = "session_unknown"
