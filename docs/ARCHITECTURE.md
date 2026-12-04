# RaidOS architecture

RaidOS runs workflows against a **mock raid simulator**. Its one rule: **an action is never replayed blindly after a failure.** After any interruption it compares what it meant to do, what it wrote down, and what is true now, then decides.

```
┌───────────── React + TypeScript (Vite) ─────────────┐
│ Dashboard · Builder (React Flow) · Live Monitor ·   │
│ Session Continuity · Chaos Lab · History            │
└──────────────┬─────────────────────┬────────────────┘
          REST │ /api/*              │ WebSocket /ws/executions/{id|live}
┌──────────────▼─────────────────────▼────────────────┐
│ FastAPI                                             │
│  runner.py ── loops run_step() (holds no state)     │
│  execution_engine ── proof-carrying steps           │
│  reconciliation_engine ── gathers 3 sources         │
│  recovery_engine ── pure decision rules             │
│  session_manager ── disconnect / reconnect          │
│  proof_engine · safety_manager · chaos_engine       │
└──────────────┬─────────────────────┬────────────────┘
               │ SQLAlchemy          │ Simulator API (actions + idempotency keys)
        raidos.db (WAL)        simulator.db (WAL)  ← the "external game server"
```

## Why two databases?

The simulator plays the part of a remote game server, so it keeps its own SQLite file and commits each action immediately. If RaidOS crashes right after sending an action, the simulator still remembers that action, just as a real server would. Recovery has to handle exactly this case.

## Proof-carrying steps

Each node type has a **step contract** in `proof_engine.py`: action, precondition, expected result, verification rule and retry policy. A journal row (`ExecutionStep`) goes through these statuses:

| Status | Meaning | Persisted when |
|---|---|---|
| PENDING | created, nothing sent | before anything else |
| STARTED | intent recorded (**write-ahead**) | *before* the action is sent |
| COMPLETED | simulator answered | after the answer |
| VERIFIED | outcome proven by a fresh observation + the simulator event for the key | together with the cursor move, in one transaction |
| UNKNOWN | cannot tell (timeout / disconnect) | immediately |
| FAILED | rejected, proven not applied | immediately |

The idempotency key `"{execution}:{seq}:{node}"` names the *logical* action. A retry reuses the key. The simulator records every key it applies, and that record is the **evidence**.

## Dual-state reconciliation (`recovery_engine.decide`)

Inputs: the intended contract, the journal step, and the observed simulator state plus the evidence for the step's key.

1. Session UNKNOWN → **PAUSE** (manual verification)
2. Journal VERIFIED → **RESUME**, but if the simulator has *no* evidence for it → **PAUSE** (conflict)
3. PENDING → **RESUME** (nothing was sent)
4. Read-only/logic step → **RESUME**
5. In flight + response still pending → **VERIFY** (observe again, no action)
6. In flight + evidence found + verified → **COMPLETE** (mark verified, **not re-sent**)
7. In flight + evidence but contradicting observation → VERIFY, then **PAUSE**
8. In flight + no evidence + precondition still true + attempts left → **RETRY** with the same key

A sixth decision, **REROUTE**, comes from the fallback engine (see Plan B below), not from reconciliation.
9. Anything else (journal says COMPLETED but no evidence, state moved, retry limit) → **PAUSE**

The engine never re-sends an in-flight step itself. Every STARTED/COMPLETED/UNKNOWN step goes through `reconcile()` first.

## Plan B: alternative moves (`fallback_engine.py`)

Pausing is always safe, but an automation that stops at every hiccup is not useful. Each action node declares **what to do if it fails**:

| `on_failure` | Alternative move |
|---|---|
| `pause` (default) | stop and ask a person |
| `fallback` | follow the node's **Plan B** branch (edge with `sourceHandle: "fallback"`, drawn dashed on the canvas) |
| `skip` | continue with the normal next node (non-critical steps only) |

**The safety rule:** Plan B is only taken when the failure is *proven* not to have changed the game: a failed precondition (nothing sent), a safety limit (nothing sent), or a synchronous rejection by the simulator (nothing applied). Uncertain failures (timeouts, disconnects, conflicts) never reroute; they go through reconciliation (VERIFY / PAUSE). The decision is recorded as **REROUTE**. The rerouted step is closed as FAILED with `rerouted_to`, so crash recovery knows there is nothing pending and never resends it. A limit of 5 reroutes per raid prevents endless loops; after that RaidOS asks a person.

The sample workflow uses:
- **Execute Deployment → Plan B → Search Match**: if the match expired and the deploy was rejected, find another base.
- **Manage Resources → skip**: an upgrade failing does not stop the raid routine.
- **Adaptive threshold** on the loot condition: after 4 searches in one raid, lower the 800K bar by 5% per search, never below 650K, so a dry spell does not search forever.

Sensitive operations (simulated gem spending) are never rerouted; they always wait for a person.

## Automation features

- **Server maintenance back-off** (`execution_engine._wait_for_maintenance`): a request refused during maintenance was provably not applied, so the step goes back to PENDING and is retried after 1, 2, 4, 8 ticks. One **WAIT** decision is recorded, and RaidOS pauses only after 8 tries.
- **Autopilot** (`autopilot.py`, `runner.autopilot_loop`): schedules (once, or every N minutes for N sessions) are stored in SQLite. A background loop starts the next due session only when no other run is active, and never on top of an unfinished battle.
- **Templates** (`workflow_engine.TEMPLATES`): farming, quick test, trophy push and big-loot routines.
- **Run report** (`reports.py`): loot, stars, decisions, automatic recoveries vs human interventions, duplicate-action check, time saved.

## Game adapters (`app/adapters`)

The engine needs five things from a game: observe, perform, find evidence, session status and time. `GameAdapter` names that boundary. The prototype ships only the simulator adapter. A vision adapter (emulator screenshots + OpenCV + OCR, ADB taps) would plug in for a game whose terms allow automation, without changing the journal, recovery, Plan B or Autopilot.

## Session Continuity (`session_manager.py`)

Disconnect: stop actions (`WAITING_RECONNECT`), commit the journal, mark DISCONNECTED, record a GAME_SESSION recovery event.

Reconnect: observe the simulator's real session, then:

| Observed | Case | Game-session decision | Then |
|---|---|---|---|
| same battle ACTIVE | 1 | RESUME | workflow reconciliation; the battle continues, no redeploy |
| same battle ENDED | 2 | COMPLETE | Record Result collects the verified result |
| UNKNOWN | 3 | PAUSE | manual verification; nothing runs |
| different battle | conflict | PAUSE | |
| battle not yet in journal | – | VERIFY | workflow reconciliation checks the deploy key |

Recovery events carry a `scope`: **GAME_SESSION** answers "what happened to the battle?" and **WORKFLOW** answers "which journal step is safe to continue?".

## Workflow Fixate

Saving a workflow always inserts a new immutable `WorkflowVersion`. An execution stores `version_id` and reads only that graph (`journal.get_graph`).

## Crash recovery

`runner.py` holds no important state. On startup (`main.py` lifespan), and in the simulated restart, `startup_recovery()` reconciles every execution that was RUNNING or RECOVERING before it may continue. SQLite runs with `journal_mode=WAL` and `synchronous=FULL`, so committed journal rows survive a process crash.

## Chaos engine

A replay creates a private simulator (`chaos-xxxx`, fixed seed 7), runs a 3-raid workflow synchronously, injects one failure in raid 2, recovers, and writes a `ChaosTest` report with checks such as no duplicate idempotency keys, the expected decision, and the expected final status. A live injection applies the same failure to the running execution.
