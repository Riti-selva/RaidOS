# RaidOS: Verified-State Self-Healing Automation Engine

> **Simulator-based prototype.** All raids, purchases and gems happen inside RaidOS's own mock raid simulator. RaidOS never automates, connects to, or interacts with any real game, account or server.

RaidOS is a visual workflow automation platform for raid routines (*check army → search → check loot → deploy → record → return home → retrain → manage resources → repeat*). It is built to **recover correctly from failures**: internet drops, backend crashes, worker interruptions, popups, delayed responses, low loot, unknown and conflicting state.

**After a failure, RaidOS never blindly replays an action.** It checks its execution journal, observes the simulator's current state, compares the two, and then decides to **RESUME**, **VERIFY**, **RETRY**, **PAUSE** or **COMPLETE**. When a step fails in a way that provably changed nothing, it takes the step's **Plan B** (**REROUTE**) instead of stopping.

## Features

- **Proof-carrying execution.** Every step has an id, action, precondition, expected result, verification rule, status, timestamp, evidence event and retry policy. A step only counts as done when it is *VERIFIED* with evidence.
- **Idempotency keys.** One key per logical action. Retries reuse the same key, and the simulator's record of each key is the proof of what happened.
- **Dual-state reconciliation.** The *intended* step contract, the *journal*, and the *observed* simulator state are compared to reach one of 5 decisions.
- **Session Continuity Manager.** Disconnect → stop actions → persist → wait → inspect the real session. Case 1 ACTIVE (resume the same battle), case 2 ENDED (record the verified result), case 3 UNKNOWN (pause for manual verification).
- **Plan B (alternative moves).** Each action node has an *If this step fails* policy: pause, take a Plan B branch, or skip. A rejected deployment automatically searches for another base, and the loot threshold adapts during a dry spell. Plan B is only used when the failure provably changed nothing.
- **Safety Drills.** 14 situations real players face (Wi-Fi drop, switching to 4G, a phone call killing the app, battery saver, server maintenance, logged in elsewhere, lag spike, pop-up offer, expired base, dry spell, power cut…), run on a separate practice village, each with a comic-strip report.
- **Autopilot.** Schedule sessions (now, at a time, every N minutes); RaidOS starts them by itself, one at a time.
- **Server maintenance auto-wait.** Refused requests are retried with exponential back-off (WAIT decision) instead of stopping.
- **Templates and run reports.** Ready-made workflows; per-run report with loot chart, automation value and recovery timeline.
- **Cartoon UI.** Raidy the mascot narrates every state, an illustrated hero, animated battles with explosions and coin rain, confetti on victories, a shaking arena on disconnect.
- **Illustrated game screen and decision animation.** The simulator is drawn as a village, search, battle and results scene, and every recovery decision animates its three sources of truth.
- **Workflow Fixate.** Every save is a new immutable version, and running executions stay pinned to the version they started with.
- **Crash-safe persistence.** SQLite in WAL mode with `synchronous=FULL`, transactions around every journal update, and startup recovery after a restart.
- **Pages.** Home, Live Arena, Workflows (React Flow builder, 12 node types, templates, Plan B branches, versions, Fixate & Run), Real Game (Companion), Autopilot, Recovery, Safety Drills, Shield, Reports, Settings. Top toolbar: run controls, Drills, notifications, sound, settings.
- **Live updates** over WebSockets after every step.
- **Shield: what if RaidOS itself fails?** Database can't be written → safe mode "no journal, no action" with back-off probes; frozen or dead worker → watchdog replaces it; automatic journal backups + integrity check; WebSocket lost → polling fallback; backend unreachable → offline mode in the app.
- **Real Game Companion.** You play a real game by hand (bots aren't allowed); RaidOS keeps the timestamped journal, times the battle and, after a real disconnect or crash, tells you the safe move ("battle probably still running, don't attack again").
- **Real network mode.** The game can run as its own server process (`game_server`), so killing it mid-battle is a real failure.
- **Settings** for speed, retry limits, Plan B limit, safety limits, sound, animations and drills, applied live and saved.
- **Chaos Replay Lab.** 10 failure types (including deployment rejected and dry spell) plus the 3 session cases, deterministic replays, live injection, and a test report.
- **Safety.** Raid limit, search limit, resource cap, retry/verify limits, emergency stop, and manual confirmation before spending (simulated) gems.

## Proposal → prototype

| Proposed feature | Where it is in the prototype |
|---|---|
| Custom workflow builder | Workflows page (React Flow, 12 node types, templates, Plan B branches) |
| Real-time execution & live dashboard | Arena page, WebSocket updates after every step |
| Dual-state reconciliation (RESUME / VERIFY / RETRY / PAUSE / COMPLETE) | `reconciliation_engine.py`, `recovery_engine.py` |
| Proof-carrying execution, step statuses, idempotency keys | `execution_engine.py`, `proof_engine.py` |
| Write-ahead journal | STARTED is committed before any action is sent |
| Session Continuity Manager (active / ended / unknown) | `session_manager.py`, Recovery page |
| Game application crash / freeze recovery | `game_recovery.py`: controlled restart (limited tries), then verify; manual pause if it won't start |
| RaidOS dashboard crash recovery | `CrashGuard`: the engine keeps running; "Restore view" rebuilds the screen from the journal |
| Backend crash recovery | startup recovery reconciles every unfinished run |
| Worker crash recovery with leases + fencing tokens | `acquire_lease` / `renew_lease`; a replaced worker is fenced out |
| Database and game server failure handling | Shield: safe mode "no journal, no action"; Session Continuity for the game server |
| Workflow Fixate (immutable versions) | every save is a new version; runs stay pinned |
| Live workflow modification | Arena → Live changes (loot target, strategy, raid count, gold) for the running run only |
| Automatic rollback (Saga) | `operator.rollback`: idempotent compensations in reverse order; battles are kept as not undoable |
| Recovery decision engine with explanations | every decision is stored with its reason and shown as an animation |
| Human-in-the-loop recovery | Arena → Your call: it happened / it did not happen / roll back / cancel |
| Evidence and audit trail | proof per step (simulator event + observation snapshot), recovery history |
| Replay and debugging | Reports → Replay (step through a run, jump to problem steps) and Compare (two runs side by side) |
| Chaos testing | Drills: 16 deterministic scenarios incl. game crash and freeze |
| Recovery score and analytics | Reports → Analytics: score, recovery time, duplicates prevented, manual cases |
| Safety and resource limits | retry, restart, Plan B, search, spend and raid limits, run timeout, emergency stop |

**Technology note.** The proposal lists Node.js, PostgreSQL, Redis + BullMQ. The hackathon prototype implements the same ideas with Python/FastAPI, SQLite in WAL mode (persistent journal, checkpoints, versions) and in-process asyncio workers with leases and fencing tokens instead of a Redis queue. The engine only talks to the database through SQLAlchemy, so moving to PostgreSQL is a connection-string change; a queue such as BullMQ or Redis would replace the in-process runner.

**Design.** The UI follows a red and black pixel-art game presentation layout (framed screen, menu bar, page counter, slides). All characters and art are original drawings made for RaidOS. The font is Inter.

## Project structure

```
raidos/
├── backend/                     Python · FastAPI · SQLAlchemy · SQLite
│   ├── app/
│   │   ├── main.py              app, startup recovery, WebSocket route
│   │   ├── api/                 workflows, executions, sessions, simulator, chaos, dashboard
│   │   ├── core/                config (.env), enums
│   │   ├── database/db.py       engines, WAL + synchronous=FULL
│   │   ├── models/              Workflow, WorkflowVersion, WorkflowNode, WorkflowExecution,
│   │   │                        ExecutionStep, RaidSession, RecoveryEvent, SimulatorState,
│   │   │                        ChaosTest, ExecutionLog
│   │   ├── schemas/             Pydantic request/response models
│   │   ├── services/
│   │   │   ├── simulator.py             mock raid simulator (separate DB = "external server")
│   │   │   ├── workflow_engine.py       graphs, versions, sample workflow
│   │   │   ├── execution_engine.py      proof-carrying step loop
│   │   │   ├── proof_engine.py          step contracts + verification rules
│   │   │   ├── reconciliation_engine.py gathers the 3 sources, applies decisions
│   │   │   ├── recovery_engine.py       pure decision rules (well tested)
│   │   │   ├── fallback_engine.py       Plan B: reroute / skip safely proven failures
│   │   │   ├── autopilot.py             scheduled sessions
│   │   │   ├── reports.py               run reports / automation value
│   │   │   ├── session_manager.py       Session Continuity Manager
│   │   │   ├── step_effects.py          VERIFIED + cursor move in one transaction
│   │   │   ├── safety_manager.py        limits, confirmations, emergency stop
│   │   │   ├── chaos_engine.py          deterministic replays + live injection
│   │   │   ├── journal.py / serializers.py / runner.py
│   │   └── websocket/manager.py
│   ├── tests/                   71 pytest tests
│   └── requirements.txt
├── frontend/                    React · TypeScript · Vite · Tailwind · React Flow
│   └── src/ pages/ components/ nodes/ context/ hooks/ services/ types/ utils/
├── docs/ ARCHITECTURE.md · API.md · DEMO_GUIDE.md
└── .env.example
```

## Setup (Windows, PowerShell)

Requirements: **Python 3.11+** and **Node.js 18+**.

Open the `raidos` folder in VS Code (or any terminal). You need **two terminals**.

### 1. Backend

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

If PowerShell refuses to run `Activate.ps1`, skip activation and call the venv's Python directly: `.\.venv\Scripts\python -m uvicorn app.main:app --reload --port 8000`.

The API now runs on http://127.0.0.1:8000, with interactive docs at http://127.0.0.1:8000/docs. The databases (`raidos.db`, `simulator.db`) and the sample workflow are created automatically.

### 2. Frontend

```powershell
cd frontend
npm install
npm run dev
```

Open **http://localhost:5173**.

> Using `--reload` with the backend is fine for development. For the "real restart" demo, run without `--reload` and press Ctrl+C / restart by hand.

## Tests

```powershell
cd backend
.\.venv\Scripts\python -m pytest -v
```

```powershell
cd frontend
npm test
npm run build
```

The backend tests cover normal execution, multiple raids, workflow version fixation, backend restart recovery, network disconnect/reconnect, the three session cases, duplicate-action prevention, proof verification, popups, the low-loot branch, emergency stop, conflicting journal/simulator state, delayed responses, and gem-spend confirmation. Most important: **a previously verified action is never executed again after a simulated crash.**

## Demo

See **[docs/DEMO_GUIDE.md](docs/DEMO_GUIDE.md)**. Short version:

1. Toolbar → **Quick Start**
2. Let 3 raids finish
3. Live Arena → Drills → **Disconnect during a battle**
4. Recovery → **Reconnect** → decision `RESUME` (same battle, no redeploy)
5. Deployments = battles: nothing repeated
6. Reports → open the run

Extra demos: the three cases on Recovery, **Crash & restart backend**, and **Run full chaos suite**.

## Configuration

Copy `.env.example` to `.env`. Every setting has a safe default, and there are no secrets.

## Limitations

- Single live execution at a time, because there is one simulator "village".
- The simulator is a deterministic state machine, not a game. OpenCV/PaddleOCR screen recognition is left as a future extension point (an observation adapter would replace `Simulator.observe()`).
- The runner is in-process asyncio. That is fine for a demo, but production would use a separate worker process.
- No authentication. It is a local hackathon prototype.
