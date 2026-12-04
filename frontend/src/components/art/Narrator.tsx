// Raidy narrates the live run: turns the execution snapshot into a mood + one sentence.
import type { ExecutionDetail } from '../../types'
import { compactNumber } from '../../utils/format'
import { MascotSays, type Mood } from './Mascot'

type Tone = 'cream' | 'red' | 'amber' | 'green'

export function narrate(live: ExecutionDetail | null): { mood: Mood; tone: Tone; text: string } {
  if (!live) return { mood: 'sleeping', tone: 'cream', text: 'Nothing running. Press Quick Start and I will take it from here.' }
  const ex = live.execution
  const sim = live.simulator
  const s = live.session
  const recent = live.recovery_events[0]
  const fresh = recent?.created_at && Date.now() - new Date(recent.created_at).getTime() < 8000

  if (ex.status === 'COMPLETED') return { mood: 'celebrate', tone: 'green', text: `All ${ex.raids_completed} raids done with ${ex.recovery_count} recoveries, and not a single action repeated. Check the report!` }
  if (ex.status === 'STOPPED') return { mood: 'sleeping', tone: 'cream', text: 'Run stopped. Every step up to here is safely in the journal.' }
  if (ex.status === 'WAITING_RECONNECT')
    return { mood: 'worried', tone: 'red', text: `Connection lost${s?.raid_id && s.session_status === 'ACTIVE' ? ` during ${s.raid_id}` : ''}! I stopped sending actions and saved my journal. I'll check the real battle state as soon as we're back.` }
  if (ex.status === 'PAUSED') {
    if (ex.pending_confirmation) return { mood: 'thinking', tone: 'amber', text: 'This step spends gems (simulated). I need your OK before I do that.' }
    if (ex.manual_verification_required) return { mood: 'alert', tone: 'amber', text: `I'm not sure what happened, so I won't guess. ${ex.pause_reason ?? ''} Please verify on the Recovery page.` }
    return { mood: 'thinking', tone: 'amber', text: `Paused: ${ex.pause_reason ?? 'waiting for you'}` }
  }
  if (sim.maintenance || sim.display_state === 'SERVER_MAINTENANCE')
    return { mood: 'sleeping', tone: 'amber', text: 'Server maintenance. Nothing was applied, so I\'m waiting a little longer each try and will resume on my own.' }
  if (fresh && recent.decision === 'REROUTE') return { mood: 'alert', tone: 'amber', text: 'Plan B! That step failed without changing anything, so I took the alternative path instead of stopping.' }
  if (fresh && recent.decision === 'COMPLETE') return { mood: 'happy', tone: 'green', text: 'Found proof that action already happened, so I marked it done. No repeat!' }
  if (fresh && recent.decision === 'RETRY') return { mood: 'thinking', tone: 'amber', text: 'The simulator proved that action never arrived, so I sent it once more with the same key.' }
  if (fresh && recent.decision === 'RESUME' && recent.trigger === 'reconnect') return { mood: 'happy', tone: 'green', text: 'Back online and the battle is still running. Rejoining the same battle, no redeploy.' }
  if (sim.popup) return { mood: 'alert', tone: 'amber', text: 'A pop-up offer appeared. Closing it safely; it never changes the raid.' }

  switch (sim.state) {
    case 'BATTLE_ACTIVE': return { mood: 'alert', tone: 'cream', text: `Battle ${sim.battle_id} in progress: ${sim.battle_progress}% destroyed. Troops are in!` }
    case 'MATCH_FOUND': {
      const total = sim.loot?.total ?? 0
      return { mood: 'thinking', tone: 'cream', text: `Found ${sim.loot?.base_id ?? 'a base'} with ${compactNumber(total)} loot. Checking it against our target…` }
    }
    case 'BATTLE_ENDED':
    case 'RESULTS': return { mood: 'happy', tone: 'green', text: `Battle over: ${sim.battle_result?.stars ?? 0} stars, ${sim.battle_result?.destruction ?? 0}% destruction. Recording the verified result.` }
    case 'HOME':
    case 'ARMY_READY': return { mood: 'happy', tone: 'cream', text: `Raid ${ex.current_raid} of ${ex.total_raids}: back in the village, getting the army ready.` }
    default: return { mood: 'happy', tone: 'cream', text: `Working on raid ${ex.current_raid} of ${ex.total_raids}.` }
  }
}

export default function Narrator({ live, size = 70 }: { live: ExecutionDetail | null; size?: number }) {
  const n = narrate(live)
  return <MascotSays mood={n.mood} tone={n.tone} size={size}>{n.text}</MascotSays>
}
