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

## The 20 required features: where they are and how to see them

| # | Feature | Where in the code | How to see / test it |
|---|---|---|---|
| 1 | Drag-and-drop workflow builder | `pages/WorkflowBuilder.tsx` (React Flow, 12 node types, templates, Plan B branches) | **Workflows** page |
| 2 | Real-time execution dashboard | `runner.py` + WebSocket `/ws/executions/live` | **Arena** page updates after every step |
| 3 | Write-ahead journal + persistent checkpoints | STARTED is committed before an action is sent; `Checkpoint` written after every verified raid in the same transaction | Reports → Replay → 💾 checkpoint buttons |
| 4 | Proof-carrying execution | `proof_engine.py` step contracts; every `ExecutionStep` stores id, action, precondition, expected result, verification rule, retry policy, timestamps, evidence | Arena → click a journal row |
| 5 | Step states PENDING, STARTED, COMPLETED, VERIFIED, FAILED, UNKNOWN | `core/enums.py` | only VERIFIED counts as done |
| 6 | Dual-state reconciliation | `reconciliation_engine.py`: intent vs journal vs observed game + evidence | Recovery → "How RaidOS decided" |
| 7 | RESUME / VERIFY / RETRY / PAUSE / COMPLETE | `recovery_engine.py` (pure rules) | every decision is stored with its reason |
| 8 | Idempotency keys | one key per logical action; retries reuse it; the simulator records every key | Reports → "repeated actions: 0" |
| 9 | Session Continuity (active / ended / unknown) | `session_manager.py` | Recovery → Try it yourself |
| 10 | Game crash, freeze, internet loss, worker crash, backend restart, database and game-server failure | `game_recovery.py`, `session_manager.py`, `runner.py` watchdog, `startup_recovery`, `failsafe.py` safe mode, real network game server | Shield page drills, Drills menu |
| 11 | Worker leases + fencing tokens | `acquire_lease` / `renew_lease`; outdated workers raise `FencedOut` | Audit log: `worker_fenced_out`, `watchdog_restart` |
| 12 | Immutable workflow versions | every save = new `WorkflowVersion`; runs keep their pinned version | edit a workflow during a run |
| 13 | Safe live parameter changes | `operator.modify` (loot target, strategy, raid count, gold) for the run only | Arena → Live changes |
| 14 | Saga rollback | `operator.rollback`: idempotent compensations in reverse order; battles kept as not undoable | Arena → Your call → Roll back |
| 15 | Human approval when uncertain | `operator.decide`: it happened / it did not happen / roll back / cancel | Arena → Your call |
| 16 | Evidence + audit logs | step evidence and recovery events; `AuditLog` for every operator request and every automatic safety action | Reports → Audit log |
| 17 | Replay and debugging | journal replay with checkpoints, problem-step jumping, run comparison | Reports → Replay, Compare |
| 18 | Configurable chaos testing | 16 built-in scenarios + `/api/chaos/custom` (raids, raid it strikes in, seed, intensity, failing restarts) | Drills → Build your own drill |
| 19 | Recovery analytics | recovery score, recovery time, duplicates prevented, manual cases | Reports → Analytics |
| 20 | Safety limits, timeouts, emergency stop | retry, verify, restart, Plan B, search, spend and raid limits, run timeout, Stop all | Settings, toolbar → Stop all |

### Critical recovery rules and where they are enforced

- **Never blindly retry an uncertain action.** In-flight steps (STARTED/COMPLETED/UNKNOWN) always go through reconciliation; RETRY only when the simulator proves the action never arrived (`recovery_engine.decide`).
- **Only VERIFIED steps count.** Raids, checkpoints and reports count verified steps only (`step_effects.finalize_verified_step`).
- **Intent before action.** STARTED is committed before `perform()` (`execution_engine.run_step`, step 9).
- **Reconcile after any restart.** `startup_recovery` runs on every backend start; the watchdog reconciles before giving a run to a new worker; the database failsafe reconciles when the journal is writable again.
- **Unknown state → UNKNOWN + PAUSE.** Session status UNKNOWN or conflicting evidence pauses with manual verification.
- **Game can't restore the session → verify or ask.** After a game-app restart the real state is verified; if the app won't start after the restart limit, RaidOS pauses for a person.
- **Outdated workers can't act.** Fencing token checked before every step and lease renewal.
- **Versions are immutable.** Saving never edits an existing version; live changes are overrides on the run, not edits.

**Technology note.** The original proposal named Node.js, PostgreSQL and Redis + BullMQ. The prototype implements the same design with Python/FastAPI, SQLite in WAL mode (synchronous=FULL) and in-process asyncio workers with leases and fencing tokens. Persistence goes through SQLAlchemy, so PostgreSQL is a connection-string change; a Redis/BullMQ queue would replace the in-process runner.

**Design.** Red and black pixel-art presentation layout (framed screen, menu bar, page counter, slides) with original pixel characters, presentation-style animations and the Inter font.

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
│   ├── tests/                   76 pytest tests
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

Automated (no servers needed):

```powershell
cd backend
.\.venv\Scripts\python -m pytest -v
```

```powershell
cd frontend
npm test
npm run build
```

**76 backend tests** cover: normal and multi-raid runs, proof verification, version pinning, backend restart and worker interruption, delayed responses, disconnects and the three session cases, game-app crash and freeze (including a game that never restarts), fencing of outdated workers, database safe mode, Plan B, maintenance back-off, live parameter changes, Saga rollback (refunded once only), human approval, run timeouts, checkpoints (and a journal behind its checkpoint pausing), the audit trail, configurable chaos, Autopilot, the Real Game Companion and settings. Most important: **a previously verified action is never executed again after a crash.**

Chaos suite in the app: Drills → **Run every scenario** (16 scenarios), or **Build your own drill** for any failure, raid, seed and intensity.

Real failure tests (with both servers running):

1. **Backend process killed mid-battle:** start a run, wait for a battle, close the backend terminal (or `Ctrl+C`), start it again. Startup recovery reconciles and the run finishes with *repeated actions: 0* (Reports).
2. **Worker killed / frozen:** Shield → *Kill the worker* or *Freeze the worker*. The watchdog replaces it within seconds (Audit log: `watchdog_restart`).
3. **Database failure:** Shield → *Database outage*. No game action is sent until *Bring the database back*; then RaidOS reconciles.
4. **Game app crash / freeze:** Shield or toolbar Drills → *Game app crash* / *freeze*: RESTART, then the real state is verified.
5. **Game server failure (real network):** run the game server as its own process (Settings → Game connection), then close its window mid-battle.

Verified during development: a real hard kill of the backend in the middle of the raid-3 battle finished 10/10 raids, 111/111 steps verified, 10 deployments for 10 battles, 0 repeated actions; a single run surviving a killed worker, a frozen worker, a database outage and a game-app crash also finished 10/10 with 0 repeated actions.

## Demo

See **[docs/DEMO_GUIDE.md](docs/DEMO_GUIDE.md)**. Short version:

1. Home → **Start 10 raids** (or Quick start in the bottom bar)
2. Arena → Drills → **Disconnect during a battle** → Recovery → **Reconnect**: RESUME, same battle, no redeploy
3. Shield → **Game app crash** → RESTART, then COMPLETE without resending
4. Arena → **Live changes**: raise the loot target while it runs
5. Drills → **Build your own drill**
6. Reports → Run report, **Replay** (with checkpoints), **Analytics**, **Audit log**

## Configuration

Copy `.env.example` to `.env`. Every setting has a safe default, and there are no secrets.

## Limitations

- Runs against the built-in deterministic simulator (or the same simulator as a separate network server). It never automates a real game: real games such as Clash of Clans forbid bots. The **Real Game** companion supports real play by keeping the journal and advising, without automating it.
- Live battle recovery in a real game would depend on the game exposing session and state information; the `GameAdapter` interface (`app/adapters`) marks where a vision adapter (OpenCV/OCR) would plug in.
- One live execution at a time (one simulated village). Chaos drills run on separate practice villages.
- Workers are in-process asyncio tasks with leases and fencing tokens; a multi-machine deployment would move them to a queue (Redis/BullMQ) and the journal to PostgreSQL.
- Saga rollback covers resource spending and leaving an un-attacked base; a started battle cannot be undone and is kept on record.
- No authentication: local hackathon prototype.
