# Hackathon demo guide

About 7 minutes. Start the backend and frontend (see README), then open **http://localhost:5173**.

> Clean start: stop the backend, delete `backend/raidos.db*` and `backend/simulator.db*`, start it again.
> Turn sound on (🔊 in the toolbar). The coins, alarm and victory fanfare help the story.

**One sentence to say first:** "RaidOS writes every move down, proves it happened, and after any failure checks the evidence before acting again, so nothing is ever done twice. The ⚡ Drills cause failures on purpose so you can watch; real failures are handled the same way, automatically."

## 1. Self-healing raids (3 min)
1. **Home.** Stats, Raidy narrating, the Shield card ("fully protected").
2. Toolbar → **Quick Start**. You land on the **Live Arena**: troops, explosions, the raid timeline, coins after each raid.
3. Let 2–3 raids finish. Click a journal row to show its proof (idempotency key, evidence event).
4. In the Live Arena **Drills** bar, click **Disconnect during a battle**. The arena shakes, an alarm plays, and Raidy: *"Connection lost… I stopped sending actions and saved my journal."*
5. **Recovery** → **3 · Reconnect**. The decision animation shows Intended → Journal → Simulator → **RESUME**: the same battle continues, no redeploy.
6. The simulator footer shows Deployments = Battles. Nothing was repeated.

## 2. What if RaidOS itself fails? (1.5 min)
1. **Shield**: every part of RaidOS (API, journal database, workers, backups, game link, live updates, Autopilot) with its *"If this fails → alternative move"*.
2. Start a run, then on Shield click **Database outage → safe mode**. RaidOS stops all game actions ("no journal, no action"). Click **Bring the database back**: it reconciles and continues by itself.
3. **Kill the worker → watchdog**: the watchdog replaces it within a few seconds, reconciling first.
4. Mention: automatic journal backups and an integrity check at startup.

## 3. Real game, real failures (1.5 min)
1. **Real Game**: "You play the real game, I keep the journal." Start a session (Clash of Clans, battle 3 min).
2. Tap **Army ready → Searching → Base found → Troops deployed**. The battle timer starts.
3. Tap **Wi-Fi dropped**: **RESUME**, "your battle is probably still running… 🚫 Don't attack again."
4. Explain: real games forbid bots, so RaidOS never taps for you. It applies the same recovery logic to *your* real play.
5. Optional, real network failure: run the game server as its own program (Settings → Game connection) and close its window mid-battle.

## 4. Automation and options (1 min)
- **Plan B**: Drills → *Base expires*. REROUTE: it searches another base instead of stopping.
- **Drills → Server maintenance**: WAIT, retries with growing pauses, resumes alone.
- **Autopilot**: schedule 3 sessions every 10 minutes; the first starts by itself. Delete it afterwards.
- **Settings**: speed, retry limits, Plan B limit, safety limits, sound/animations/drills.
- **Safety Drills** → *Run every scenario*: 14 real-world situations with comic-strip reports.

## 5. Finish
Let the run end. The **VICTORY!** banner appears, then **See report**: loot chart, automation value, recovery timeline, 0 repeated actions.

## Talking points
- "A crash doesn't mean the action failed": evidence → COMPLETE, never re-sent.
- RETRY only when the game proves the action never arrived, using the same idempotency key.
- Plan B only when a failure provably changed nothing. Uncertain means verify or pause.
- No journal, no action: if RaidOS can't write down what it's about to do, it doesn't do it.
