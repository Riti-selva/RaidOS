# Hackathon demo guide

Total time: about 6 minutes. Start the backend and frontend first (see README), then open **http://localhost:5173**. The **Guided demo** card on the Overview page follows the same steps and ticks each one off as you go.

> For the cleanest demo, start from a fresh database: stop the backend, delete `backend/raidos.db*` and `backend/simulator.db*`, then start it again.

**One sentence to say first:** "The amber *Demo controls* cause failures on purpose so you can watch recovery. In a real deployment failures happen by themselves and RaidOS recovers automatically."

## Main demo: disconnect in the middle of a battle

1. **Overview.** Point out the stats, the live **System architecture** diagram (green lines mean every link is up) and the simulator-only notice.
2. **Workflows.** The sample *10-Raid Farming Routine* is loaded. Show the `Loot ≥ 800K?` condition (TRUE → deploy, FALSE → search again), `Repeat x10`, and the version history.
3. Click **Fixate & Run**. You land on **Live Run**.
4. Let **3 raids finish** (about 30 s). The raid timeline shows DONE stamps with loot and stars. In the journal, click a row to show its proof.
5. In **Demo controls**, click **Disconnect during a battle**. The moment raid 4's battle starts, the connection is cut:
   - red banner: *"Connection lost during battle battle-0004…"*
   - status `WAITING_RECONNECT`, and the architecture diagram's simulator link turns red
   - nothing more is sent while offline
6. Open **Recovery**. Show *Current session*: battle ID, connection `DISCONNECTED`, battle status `ACTIVE`.
7. In **Try it yourself**, click **3 · Reconnect** (the server reports `active` by default).
   - *Latest recovery decision* shows **RESUME**: the same battle is still active, so RaidOS reconnects with no redeploy.
8. Back on **Live Run**: the same battle finishes. The simulator footer shows **Deployments = Battles**, so nothing was repeated.
9. **Journal** → **Journal** button on the run → **Recovery report** tab lists the disconnect and the decision.

## Plan B: what happens when an action fails?

Judges will ask this. Show it in about 30 seconds:

1. On **Workflows**, point at the dashed **PLAN B** line from *Execute Deployment* back to *Search Match*, and select the node to show **"If this step fails: Take Plan B"**.
2. On **Live Run**, in the simulator panel's demo triggers, click **Reject next deploy**.
3. When the next deployment happens, the server rejects it ("match expired"). The **RaidOS just recovered** panel animates: Intended → Journal (FAILED) → Simulator (proven not applied) → **REROUTE**. RaidOS searches for another base and the raid continues.
4. Explain the rule: *Plan B only when the failure is proven not to have changed the game. If it's uncertain, RaidOS verifies or pauses instead.*

Bonus: click **Dry spell**. The next bases sit just under 800K, and the log shows the threshold adapting (*"relaxed from 800,000 after 5 searches"*) instead of searching forever.

## The other two cases (Recovery → Try it yourself)

Each **Run** button takes about 1 second and always gives the same result on a separate simulator.

| Case | Expected | Shows |
|---|---|---|
| Battle still active | RESUME | same battle finished, deployments = raids |
| Battle ended while offline | COMPLETE | verified result recorded, no resume attempted |
| Status unknown | PAUSE | no new deployment while paused |

Live version: disconnect, click **ended** or **unknown**, then **Reconnect**. For *unknown*, a yellow **"RaidOS needs you to verify the battle"** prompt appears; answer it with one of its two buttons.

## Backend crash during a run

- **Simulated:** Live Run → Demo controls → **Crash & restart backend**. The backend "dies" right after sending its next action, restarts, and the log shows `backend_restart → COMPLETE … WITHOUT re-sending`.
- **Real:** press **Ctrl+C** in the backend terminal during a run, then start it again. It reconciles on startup and continues.

## Chaos Lab

Click **Run full chaos suite**. All 13 scenarios run deterministically. Clicking a row opens its report: failure type, saved state, observed state, decisions, *Action repeated? No duplicates*, final result.

## Talking points

- "A crash doesn't mean the action failed." STARTED + evidence → COMPLETE, never re-sent.
- RETRY only happens when the simulator proves the action did **not** happen, and it reuses the same idempotency key.
- When the state is unknown or the evidence conflicts, RaidOS pauses and asks a person.
- Workflow Fixate: edit the workflow during a run and save. The run keeps its pinned version.

## New in v3 (show these if time allows)

- **Scenario Lab:** click *Run every scenario*. 14 real-world situations, each with a comic-strip report (what happened → what RaidOS saw → decision → result). Good picks for judges: *Phone call kills the app* (COMPLETE, no repeat), *Server maintenance break* (WAIT, resumes alone), *Base expires as you attack* (REROUTE / Plan B).
- **Autopilot:** create a schedule ("every 10 minutes, 3 sessions, as soon as possible"). Within a few seconds the first session starts by itself. Delete the schedule afterwards so it doesn't start runs during the rest of the demo.
- **Reports:** open the latest run: loot chart, automation value (fixed automatically vs needed a person), repeated actions = 0.
- **Plug in a real game** card (Command Center): explains the adapter boundary and why we never automate Clash of Clans.
