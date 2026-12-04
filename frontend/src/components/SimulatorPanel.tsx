// A small game-like view of the mock simulator + manual testing triggers.
import { Coins, Crown, Droplet, Gem, Shield, Star, Swords, WifiOff, X } from 'lucide-react'
import type { SimulatorSnapshot } from '../types'
import { api, errorMessage } from '../services/api'
import { useToast } from '../context/ToastContext'
import { compactNumber } from '../utils/format'
import { Badge, Progress } from './ui'

const SCREEN_STYLE: Record<string, string> = {
  HOME: 'from-emerald-900 to-ink-900', ARMY_READY: 'from-emerald-900/80 to-ink-900',
  SEARCHING: 'from-sky-900/80 to-ink-900', MATCH_FOUND: 'from-indigo-900/80 to-ink-900',
  BATTLE_ACTIVE: 'from-orange-900/80 to-ink-900', BATTLE_ENDED: 'from-violet-900/80 to-ink-900',
  RESULTS: 'from-violet-900/80 to-ink-900', CONNECTION_LOST: 'from-rose-950/80 to-ink-900',
  RECONNECTING: 'from-sky-950/80 to-ink-900', SESSION_UNKNOWN: 'from-amber-950/80 to-ink-900',
  UNEXPECTED_POPUP: 'from-fuchsia-950/80 to-ink-900',
}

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

      {/* "game screen" */}
      <div className={`relative m-3 overflow-hidden rounded-lg border border-ink-600 bg-gradient-to-b ${SCREEN_STYLE[screen] ?? 'from-ink-800 to-ink-900'} p-4`}>
        <div className="flex items-center justify-between">
          <Badge value={screen} />
          <span className="text-[11px] text-slate-400">Session: <b className="text-slate-200">{sim.session_status}</b></span>
        </div>

        <div className="mt-4 min-h-[92px]">
          {screen === 'CONNECTION_LOST' && (
            <div className="flex flex-col items-center gap-1 py-2 text-rose-300"><WifiOff size={28} /><span className="text-sm font-medium">Connection lost</span></div>
          )}
          {screen === 'SESSION_UNKNOWN' && (
            <div className="py-2 text-center text-sm text-amber-300">Server cannot confirm the battle state.<br /><span className="text-xs text-amber-200/70">Last known battle: {sim.battle_id ?? 'none'}</span></div>
          )}
          {screen === 'UNEXPECTED_POPUP' && (
            <div className="mx-auto max-w-[240px] rounded-lg border border-fuchsia-400/40 bg-fuchsia-500/10 p-3 text-center text-sm text-fuchsia-200">
              <X size={14} className="ml-auto opacity-60" />{sim.popup}
            </div>
          )}
          {(screen === 'MATCH_FOUND' || screen === 'SEARCHING') && sim.loot && (
            <div>
              <div className="text-xs text-slate-400">Opponent base <span className="mono">{sim.loot.base_id}</span></div>
              <div className="mt-2 grid grid-cols-3 gap-2 text-sm">
                <Res icon={<Coins size={13} className="text-yellow-400" />} v={sim.loot.gold} />
                <Res icon={<Droplet size={13} className="text-fuchsia-400" />} v={sim.loot.elixir} />
                <Res icon={<Droplet size={13} className="text-slate-300" />} v={sim.loot.dark_elixir} />
              </div>
              <div className="mt-2 text-xs text-slate-400">Total loot <b className={sim.loot.total >= 800000 ? 'text-emerald-300' : 'text-amber-300'}>{compactNumber(sim.loot.total)}</b></div>
            </div>
          )}
          {(screen === 'BATTLE_ACTIVE' || screen === 'BATTLE_ENDED' || screen === 'RESULTS') && (
            <div>
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Battle <span className="mono text-slate-200">{sim.battle_id}</span></span>
                <span>{sim.battle_progress}%</span>
              </div>
              <div className="mt-2"><Progress value={sim.battle_progress} tone={screen === 'BATTLE_ACTIVE' ? 'bg-orange-400' : 'bg-violet-400'} /></div>
              {sim.battle_result && (
                <div className="mt-3 flex items-center gap-3 text-sm">
                  <span className="flex">{[0, 1, 2].map(i => <Star key={i} size={16} className={i < sim.battle_result!.stars ? 'fill-yellow-400 text-yellow-400' : 'text-ink-500'} />)}</span>
                  <span className="text-slate-300">{sim.battle_result.destruction}% destruction</span>
                  <Badge value={sim.battle_result.victory ? 'VICTORY' : 'DEFEAT'} tone={sim.battle_result.victory ? 'green' : 'red'} />
                </div>
              )}
            </div>
          )}
          {(screen === 'HOME' || screen === 'ARMY_READY' || screen === 'RECONNECTING') && (
            <div className="flex items-center gap-3 py-2">
              <Crown size={26} className="text-emerald-300/80" />
              <div className="text-sm">
                <div className="text-slate-200">Village</div>
                <div className="flex items-center gap-1 text-xs text-slate-400"><Shield size={12} /> Army {sim.army_ready ? <b className="text-emerald-300">ready</b> : <b className="text-amber-300">training needed</b>}</div>
              </div>
            </div>
          )}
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
