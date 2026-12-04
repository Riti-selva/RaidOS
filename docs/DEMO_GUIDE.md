# Hackathon demo guide

Total time: about 6–8 minutes. Start the backend and frontend first (see README), then open **http://localhost:5173**.

> Tip: a fresh database gives the cleanest demo. Stop the backend, delete `backend/raidos.db*` and `backend/simulator.db*`, and start it again.

## Main demo: disconnect during raid 4

1. **Dashboard.** Point out the stat cards, the system status panel (SQLite WAL), the simulator panel and the "Simulator prototype" notice.
2. **Workflow Builder.** The sample *10-Raid Farming Routine* is already loaded. Show the `Loot ≥ 800K?` condition with its TRUE branch to *Execute Deployment* and its FALSE branch back to *Search Match*, the `Repeat x10` node, and the version history panel.
3. Press **Run workflow**. You land on the **Live Monitor**.
4. Let **3 raids finish** (about 30 s). Point at the journal: every row is VERIFIED, and clicking a row shows its proof (event id and verification rule).
5. In **raid 4**, wait until the simulator panel shows **BATTLE_ACTIVE**, then click **Inject Network Failure**.
   - The banner turns red and the status becomes `WAITING_RECONNECT`.
   - The log shows *stopped issuing actions, journal persisted*.
6. Open **Session Continuity**. Show the session ID, raid (battle) ID, last confirmed state, and connection `DISCONNECTED`.
7. Click **Battle still ACTIVE** (step 2), then **Reconnect** (step 3).
   - Toast: `CASE_1_SAME_SESSION_ACTIVE: RESUME – Same battle battle-0004 is still ACTIVE…`
   - The game-session history shows RESUME. The workflow history shows RESUME.
8. Back on the **Live Monitor**, the same battle finishes. Point at the simulator footer: **Deployments = 4**, not 5. Nothing was repeated.
9. Let the remaining raids complete (or show a few and move on).
10. **Execution History** → **Journal** → the **Recovery report** tab lists the disconnect and the reconnect decision.

## Extra demos (Session Continuity page → deterministic scenarios)

Each one takes about 1 second and always gives the same result.

| Button | Shows |
|---|---|
| Case 1 · Same battle still active | RESUME, same battle finished, deploys = raids |
| Case 2 · Battle ended while offline | COMPLETE, verified result recorded, no resume attempted |
| Case 3 · Session status unknown | PAUSE, *new deployments = 0* while paused |

You can also do case 2 or case 3 live: disconnect during a battle, choose **Battle ENDED** or **UNKNOWN**, then press Reconnect. For UNKNOWN, finish with *I verified: battle is active/ended*.

## Backend restart during execution

- **Simulated:** on the Live Monitor click **Restart Backend Simulation**. The backend "crashes" right after sending its next simulator action, before writing COMPLETED. After 1.5 s it restarts and reconciles. The log shows `backend_restart → COMPLETE: Evidence found … WITHOUT re-sending`.
- **Real:** while a workflow runs, press **Ctrl+C** in the backend terminal, then start it again. On startup it reconciles the journal against the simulator and the run continues where it stopped.

## Chaos Replay Lab

Click **Run full chaos suite**. All 11 scenarios run deterministically. The test report shows passed/failed, and clicking a row opens the full report: failure type, last saved state, observed state, reconciliation steps, decision, *Action repeated? No duplicates*, and the final result.

## Talking points

- "A crash does not mean the action failed." STARTED + evidence → COMPLETE, never re-sent.
- "No evidence and the precondition still holds" is the only case that may RETRY, and the retry reuses the same idempotency key.
- When state is UNKNOWN or the evidence conflicts, RaidOS pauses and asks a human.
- Workflow Fixate: edit the workflow while it runs and save. The run stays on its pinned version.
