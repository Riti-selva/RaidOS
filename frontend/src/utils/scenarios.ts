// Real-world scenario library.
// Each card is a situation real mobile players run into. It maps to a
// deterministic chaos experiment on the backend, so the outcome is real and repeatable.

export type ScenarioGroup = 'Connection' | 'Device' | 'Server' | 'Game'

export interface Scenario {
  type: string            // backend chaos type
  title: string
  art: string             // big cartoon emoji used as the illustration
  badge: string           // small emoji in the corner
  group: ScenarioGroup
  story: string           // what happens in real life
  expect: string          // expected decision
  lesson: string          // one-line takeaway for judges
}

export const SCENARIOS: Scenario[] = [
  { type: 'session_active', title: 'Wi-Fi drops mid-battle', art: '📶', badge: '⚔️', group: 'Connection',
    story: 'Your Wi-Fi blinks out while troops are fighting. When it comes back, the battle is still running.',
    expect: 'RESUME', lesson: 'Rejoins the same battle. Troops are never deployed twice.' },
  { type: 'network_disconnect', title: 'Router restarts during a raid', art: '🛜', badge: '🔁', group: 'Connection',
    story: 'The home router reboots for an update in the middle of raid 2.',
    expect: 'RESUME', lesson: 'Stops all actions while offline, then continues from the verified step.' },
  { type: 'session_ended', title: 'Switching Wi-Fi to mobile data', art: '📱', badge: '🏁', group: 'Connection',
    story: 'You walk out of the house; the phone hands over to 4G. By the time it reconnects, the battle has ended.',
    expect: 'COMPLETE', lesson: 'Does not pretend to resume. Records the verified result and moves on.' },
  { type: 'unknown_state', title: 'Signal lost in a train tunnel', art: '🚇', badge: '❓', group: 'Connection',
    story: 'Deep in a tunnel the game server cannot even confirm what happened to the battle.',
    expect: 'PAUSE', lesson: 'Never guesses. Waits for a person to verify, then resumes safely.' },
  { type: 'session_unknown', title: 'Logged in on another device', art: '💻', badge: '📱', group: 'Device',
    story: 'Someone opens the same account on a tablet. The phone session can no longer trust its state.',
    expect: 'PAUSE', lesson: 'No new raid starts blindly while the account state is unknown.' },
  { type: 'backend_restart', title: 'Phone call kills the app', art: '📞', badge: '💥', group: 'Device',
    story: 'A call comes in right after troops were sent. The app is killed before it can write "done".',
    expect: 'COMPLETE', lesson: 'Finds proof the deploy happened and does NOT send it again.' },
  { type: 'worker_interruption', title: 'Battery saver closes the app', art: '🔋', badge: '😴', group: 'Device',
    story: 'Battery saver kills the app a split second before it taps "deploy".',
    expect: 'RETRY', lesson: 'Proves the tap never arrived, then sends it exactly once.' },
  { type: 'conflicting_journal', title: 'Power cut corrupts the save', art: '⚡', badge: '🧾', group: 'Device',
    story: 'A power cut leaves a save record that claims a battle the server never saw.',
    expect: 'PAUSE', lesson: 'Detects the conflict and stops safely instead of trusting bad data.' },
  { type: 'delayed_response', title: 'Lag spike on a busy evening', art: '🐢', badge: '⏱️', group: 'Server',
    story: 'The tap lands, but the server reply arrives seconds too late.',
    expect: 'COMPLETE', lesson: 'Looks again for evidence instead of re-tapping.' },
  { type: 'server_maintenance', title: 'Server maintenance break', art: '🛠️', badge: '⏳', group: 'Server',
    story: 'The game goes into a short maintenance break just as you attack.',
    expect: 'WAIT', lesson: 'Waits with growing pauses and resumes on its own. No human needed.' },
  { type: 'game_crash', title: 'Game app crashes after a tap', art: '📵', badge: '⚔️', group: 'Device',
    story: 'The game app crashes a split second after troops were sent. The battle may already be running on the server.',
    expect: 'RESTART', lesson: 'Restarts the app, finds proof the attack happened and never attacks twice.' },
  { type: 'game_freeze', title: 'Game freezes mid-battle', art: '🥶', badge: '🔄', group: 'Device',
    story: 'The screen freezes during a battle and ignores every tap.',
    expect: 'RESTART', lesson: 'Force-closes and restarts the game, then rejoins the same battle.' },
  { type: 'unexpected_popup', title: 'Surprise offer pop-up', art: '🎁', badge: '💎', group: 'Game',
    story: 'A "special offer" window covers the screen during the search.',
    expect: 'RESUME', lesson: 'Closes it safely; it never buys anything or repeats a step.' },
  { type: 'deploy_rejected', title: 'Base expires as you attack', art: '⌛', badge: '🛡️', group: 'Game',
    story: 'The opponent base gets a shield right as troops are sent. The server rejects the attack.',
    expect: 'REROUTE', lesson: 'Plan B: nothing was applied, so it searches for another base.' },
  { type: 'low_loot', title: 'Only poor bases around', art: '🪙', badge: '🔍', group: 'Game',
    story: 'The next few bases have almost no loot.',
    expect: 'RESUME', lesson: 'Follows the "search again" branch instead of attacking bad bases.' },
  { type: 'dry_spell', title: 'Night-time dry spell', art: '🌵', badge: '🌙', group: 'Game',
    story: 'Late at night every base is just under your 800K target.',
    expect: 'RESUME', lesson: 'Adaptive threshold: lowers the bar step by step instead of searching forever.' },
]

export const GROUP_STYLE: Record<ScenarioGroup, { chip: string; bg: string; emoji: string }> = {
  Connection: { chip: 'border-sky-400/40 bg-sky-900 text-sky-300', bg: 'bg-sky-900', emoji: '📡' },
  Device: { chip: 'border-violet-400/40 bg-violet-900 text-violet-300', bg: 'bg-violet-900', emoji: '📱' },
  Server: { chip: 'border-amber-400/50 bg-amber-950 text-amber-300', bg: 'bg-amber-900', emoji: '🖥️' },
  Game: { chip: 'border-emerald-400/40 bg-emerald-900 text-emerald-300', bg: 'bg-emerald-900', emoji: '🎮' },
}

export function scenarioOf(type: string): Scenario | undefined {
  return SCENARIOS.find(s => s.type === type)
}
