// Configurable chaos experiment: pick the failure, when it strikes and how hard.
// Runs on a separate practice village with a fixed seed, so the same settings
// always give the same result.
import { useState } from 'react'
import { FlaskConical } from 'lucide-react'
import { api, errorMessage } from '../services/api'
import { useToast } from '../context/ToastContext'
import type { ChaosTest } from '../types'
import { Panel } from './ui'
import { SCENARIOS } from '../utils/scenarios'
import { sfx } from '../utils/sfx'

const INTENSITY: Record<string, string> = {
  low_loot: 'Poor bases in a row',
  server_maintenance: 'Requests refused by maintenance',
  dry_spell: 'Bases just under the target',
}
const RESTARTS = new Set(['game_crash', 'game_freeze'])

export default function CustomDrill({ onResult }: { onResult: (t: ChaosTest) => void }) {
  const toast = useToast()
  const [f, setF] = useState({ chaos_type: 'network_disconnect', raids: 3, at_raid: 2, seed: 7, intensity: 3, restart_failures: 0 })
  const [busy, setBusy] = useState(false)

  const run = async () => {
    if (f.at_raid > f.raids) { toast('The failure must strike in one of the workflow\'s raids', 'warn'); return }
    setBusy(true)
    try {
      const t = await api.chaosCustom({ ...f, intensity: INTENSITY[f.chaos_type] ? f.intensity : null })
      onResult(t)
      if (t.passed) sfx.recover(); else sfx.error()
      toast(`Custom drill: ${t.passed ? 'handled correctly' : 'check the report'} (${t.report.recovery_decision}, ${t.report.final_status.toLowerCase()})`, t.passed ? 'success' : 'warn')
    } catch (e) { toast(errorMessage(e), 'error'); sfx.error() } finally { setBusy(false) }
  }

  const num = (k: 'raids' | 'at_raid' | 'seed' | 'intensity' | 'restart_failures', label: string, min: number, max: number) => (
    <label className="label">{label}
      <input className="input mt-1" type="number" min={min} max={max} value={f[k]}
        onChange={e => setF({ ...f, [k]: Math.min(max, Math.max(min, Number(e.target.value) || min)) })} />
    </label>
  )

  return (
    <Panel title="Build your own drill" icon={<FlaskConical size={15} />}>
      <p className="mb-3 text-[14px] text-slate-400">Choose the failure, the raid it strikes in and how hard it hits. Same settings, same result, every time.</p>
      <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-6">
        <label className="label md:col-span-2">Failure
          <select className="input mt-1" value={f.chaos_type} onChange={e => setF({ ...f, chaos_type: e.target.value })}>
            {SCENARIOS.map(s => <option key={s.type} value={s.type}>{s.title}</option>)}
          </select>
        </label>
        {num('raids', 'Raids in workflow', 1, 10)}
        {num('at_raid', 'Strikes in raid', 1, 10)}
        {num('seed', 'Seed', 0, 1000000)}
        {INTENSITY[f.chaos_type] ? num('intensity', INTENSITY[f.chaos_type], 0, 30)
          : RESTARTS.has(f.chaos_type) ? num('restart_failures', 'Restarts that fail', 0, 10)
          : <div className="label self-end pb-2 text-slate-600">no extra setting</div>}
      </div>
      <button className="btn-primary mt-3" disabled={busy} onClick={run}>{busy ? 'Running…' : 'Run custom drill'}</button>
    </Panel>
  )
}
