// Mock simulator panel: illustrated game screen, resources, counters and demo triggers.
import { Coins, Droplet, Gem, Swords } from 'lucide-react'
import type { SimulatorSnapshot } from '../types'
import { api, errorMessage } from '../services/api'
import { useToast } from '../context/ToastContext'
import { compactNumber } from '../utils/format'
import GameScreen from './GameScreen'
import { Badge } from './ui'

export default function SimulatorPanel({ sim, controls = true, onChange }: {
  sim: SimulatorSnapshot | null | undefined; controls?: boolean; onChange?: () => void
}) {
  const toast = useToast()
  if (!sim) return <div className="panel p-4 text-sm text-slate-500">Simulator state unavailable</div>

  const trigger = async (event: string) => {
    try {
      const r = await api.simulatorEvent(event)
      toast(r.message, 'warn')
      onChange?.()
    } catch (e) { toast(errorMessage(e), 'error') }
  }

  const screen = sim.display_state
  const r = sim.resources
  return (
    <div className="panel overflow-hidden">
      <div className="panel-head">
        <div className="flex items-center gap-2">
          <Swords size={15} className="text-slate-500" />
          <h3 className="panel-title">Mock Raid Simulator</h3>
        </div>
        <span className="mono text-slate-500">{sim.sim_id}</span>
      </div>

      {/* illustrated game screen */}
      <div className="hud m-3 mt-4 border border-ink-600 bg-black p-1.5">
        <span className="hud-cross -left-[6px] -top-[6px]" /><span className="hud-cross -right-[6px] -top-[6px]" />
        <span className="hud-cross -bottom-[6px] -left-[6px]" /><span className="hud-cross -bottom-[6px] -right-[6px]" />
        <span className="hud-tag -top-[8px] left-4">[ GAME FEED ]</span>
        <span className="hud-tag -top-[8px] right-4"><span className="rec-dot" />{sim.network_up ? 'LIVE' : 'NO SIGNAL'}</span>
        <GameScreen sim={sim} />
        <div className="flex items-center justify-between px-1.5 pb-0.5 pt-1.5">
          <Badge value={screen} />
          <span className="text-[11px] text-ink-700">Battle status: <b className="text-ink-950">{sim.session_status === 'NONE' ? 'no battle' : sim.session_status.toLowerCase()}</b></span>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-2 px-3 pb-3 text-xs">
        <Res icon={<Coins size={12} className="text-yellow-400" />} v={r.gold} />
        <Res icon={<Droplet size={12} className="text-fuchsia-400" />} v={r.elixir} />
        <Res icon={<Droplet size={12} className="text-slate-300" />} v={r.dark_elixir} />
        <Res icon={<Gem size={12} className="text-emerald-400" />} v={r.gems} />
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-ink-700 px-4 py-2 text-[11px] text-slate-500">
        <span>Searches <b className="text-slate-300">{sim.search_counter}</b></span>
        <span>Deployments <b className="text-slate-300">{sim.deploy_count}</b></span>
        <span>Battles <b className="text-slate-300">{sim.battle_counter}</b></span>
        {sim.response_pending && <span className="text-amber-300">response in flight…</span>}
        {sim.forced_low_loot > 0 && <span className="text-amber-300">{sim.forced_low_loot} low-loot bases queued</span>}
      </div>

      {controls && (
        <div className="border-t border-ink-700 p-3">
          <div className="mb-2 flex items-center gap-2"><span className="stamp !rotate-0 border-amber-400/70 text-amber-300">Demo</span><span className="label">Simulator triggers · cause failures on purpose</span></div>
          <div className="flex flex-wrap gap-1.5">
            {sim.network_up
              ? <button className="btn-danger !px-2 !py-1 text-xs" onClick={() => trigger('network_down')}>Network down</button>
              : <button className="btn-success !px-2 !py-1 text-xs" onClick={() => trigger('network_up')}>Network up</button>}
            <button className="btn-ghost !px-2 !py-1 text-xs" onClick={() => trigger('popup')}>Show popup</button>
            <button className="btn-ghost !px-2 !py-1 text-xs" onClick={() => trigger('low_loot')}>Low-loot bases</button>
            <button className="btn-ghost !px-2 !py-1 text-xs" onClick={() => trigger('delay_response')}>Delay response</button>
            <button className="btn-ghost !px-2 !py-1 text-xs" onClick={() => trigger('reject_deploy')}>Reject next deploy</button>
            <button className="btn-ghost !px-2 !py-1 text-xs" onClick={() => trigger('dry_spell')}>Dry spell</button>
            <button className="btn-ghost !px-2 !py-1 text-xs" onClick={() => trigger('crash_app')}>Crash game app</button>
            <button className="btn-ghost !px-2 !py-1 text-xs" onClick={() => trigger('freeze_app')}>Freeze game app</button>
          </div>
        </div>
      )}
    </div>
  )
}

function Res({ icon, v }: { icon: React.ReactNode; v: number }) {
  return (
    <div className="flex items-center gap-1.5 rounded-md bg-ink-800/80 px-2 py-1 tabular-nums text-slate-200">
      {icon}{compactNumber(v)}
    </div>
  )
}
