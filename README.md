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
- **Real-world Scenario Lab.** 14 situations real players face (Wi-Fi drop, switching to 4G, phone call killing the app, battery saver, server maintenance, logged in elsewhere, lag spike, pop-up offer, expired base, dry spell, power cut…). Each runs a deterministic experiment and returns a 4-panel comic-strip report.
- **Autopilot.** Schedule sessions (now, at a time, every N minutes); RaidOS starts them by itself, one at a time.
- **Server maintenance auto-wait.** Refused requests are retried with exponential back-off (WAIT decision) instead of stopping.
- **Templates and run reports.** Ready-made workflows; per-run report with loot chart, automation value and recovery timeline.
- **Cartoon UI.** Raidy the mascot narrates every state, an illustrated hero, animated battles with explosions and coin rain, confetti on victories, a shaking arena on disconnect.
- **Illustrated game screen and decision animation.** The simulator is drawn as a village, search, battle and results scene, and every recovery decision animates its three sources of truth.
- **Workflow Fixate.** Every save is a new immutable version, and running executions stay pinned to the version they started with.
- **Crash-safe persistence.** SQLite in WAL mode with `synchronous=FULL`, transactions around every journal update, and startup recovery after a restart.
- **Six pages (Field Journal design).** Overview (with a guided demo and live architecture diagram), Workflows (React Flow builder, 12 node types, branches, repeat count, versions, Fixate & Run), Live Run (raid timeline, loot strip, journal with proofs), Recovery, Journal, Chaos Lab.
- **Live updates** over WebSockets after every step.
- **Demo controls**, clearly labelled: *Disconnect during a battle*, crash & restart, popups, low loot, and the 3 session cases, so judges can trigger failures on purpose.
- **Chaos Replay Lab.** 10 failure types (including deployment rejected and dry spell) plus the 3 session cases, deterministic replays, live injection, and a test report.
- **Safety.** Raid limit, search limit, resource cap, retry/verify limits, emergency stop, and manual confirmation before spending (simulated) gems.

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
│   ├── tests/                   48 pytest tests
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

1. Overview → **Quick Start** (the *Guided demo* card follows along)
2. Let 3 raids finish
3. Live Run → Demo controls → **Disconnect during a battle**
4. Recovery → **Reconnect** → decision `RESUME` (same battle, no redeploy)
5. Deployments = battles: nothing repeated
6. Journal → **Journal** → **Recovery report**

Extra demos: the three cases on Recovery, **Crash & restart backend**, and **Run full chaos suite**.

## Configuration

Copy `.env.example` to `.env`. Every setting has a safe default, and there are no secrets.

## Limitations

- Single live execution at a time, because there is one simulator "village".
- The simulator is a deterministic state machine, not a game. OpenCV/PaddleOCR screen recognition is left as a future extension point (an observation adapter would replace `Simulator.observe()`).
- The runner is in-process asyncio. That is fine for a demo, but production would use a separate worker process.
- No authentication. It is a local hackathon prototype.
