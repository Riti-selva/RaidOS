# RaidOS: Progress Report (checkpoint submission)

**Project:** RaidOS, a Verified-State Self-Healing Automation Engine
**Status:** working MVP, runs end to end. Polishing and extra features continue until the final deadline.

## What RaidOS does

RaidOS is a visual workflow automation platform for raid-style routines (check army → search → check loot → deploy → record result → return home → retrain → manage resources → repeat). It runs against our own **mock raid simulator**. It never touches a real game, account or server.

Its main idea: **after a failure, RaidOS never blindly replays an action.** It compares three things: what the workflow intended, what its journal recorded, and what the simulator shows right now. Then it decides to **RESUME, VERIFY, RETRY, PAUSE or COMPLETE**.

## Completed so far

**Core engine (backend: Python, FastAPI, SQLAlchemy, SQLite in WAL mode)**
- Proof-carrying execution: each step has an ID, precondition, expected result, verification rule, retry policy, status, timestamp and evidence. A step counts as done only when it is VERIFIED.
- Idempotency keys, so a logical action is never performed twice.
- Dual-state reconciliation and a rule-based recovery engine with 5 decisions.
- Session Continuity Manager for internet loss: stop actions, save the journal, wait, check the real session, then handle the 3 cases (battle still active → resume the same battle; battle ended → record the verified result; unknown → pause for manual verification).
- Workflow versioning: every save is a new immutable version, and running executions stay pinned to their version.
- Crash recovery: the backend reconciles all unfinished runs on startup.
- Safety: raid, search, spend and retry limits, an emergency stop, and manual confirmation for simulated gem spending.
- Deterministic mock simulator with 11 states (HOME, BATTLE_ACTIVE, CONNECTION_LOST, SESSION_UNKNOWN, UNEXPECTED_POPUP and others).
- REST API plus WebSockets for live updates.

**Frontend (React, TypeScript, Vite, Tailwind, React Flow): all 6 pages work**
1. Dashboard: stats, current run, system status, Quick Start
2. Visual Workflow Builder: 12 drag-and-drop node types, conditional branches, repeat count, properties panel, save/load/run, version history
3. Live Execution Monitor: live diagram, journal with proofs, logs, controls, failure injection
4. Session Continuity Center: live network drill plus the 3 test scenarios
5. Chaos Replay Lab: 8 failure types plus 3 session cases, deterministic replays and a test report
6. Execution History: per-run journal and recovery report

**Testing and verification**
- 62 backend tests (pytest), all passing (Plan B, maintenance, Autopilot, failsafe, real game server, Companion, settings). They include "a verified action is never executed again after a crash".
- 9 frontend unit tests (Vitest), all passing. The production build succeeds.
- Chaos suite: **14 of 14 real-world scenarios handled correctly**, with zero duplicate actions.
- Tested live in the browser: disconnecting during the raid-4 battle resumed the same battle with no redeploy. A real backend kill and restart still finished 10/10 raids with exactly 10 deployments.

**Docs:** README, architecture notes, API reference, demo guide.

## Plan for the remaining hours

- UI polish and demo rehearsal
- Demo video / screenshots
- Docker setup for one-command start (optional)
- Stretch goal: an OpenCV/OCR observation adapter (future screen recognition)

## Known limitations

- One live execution at a time (one simulated village)
- In-process background runner (fine for the demo; production would use a separate worker)
- No login (local prototype)
