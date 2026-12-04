// Live Run raid timeline (Field Journal design): finished raids get a DONE stamp,
// the current raid shows its step checklist, later raids are queued.
// Everything comes from the live execution snapshot sent by the backend.
import { CheckCircle2, CircleDot, Circle, Star } from 'lucide-react'
import type { ExecutionDetail } from '../types'
import { compactNumber, duration, percent } from '../utils/format'

// The checklist groups of one raid, in order.
const PHASES = [
  { label: 'Check army', nodes: ['check_army'] },
  { label: 'Search for a match & check loot', nodes: ['search_match', 'check_loot', 'condition'] },
  { label: 'Deploy troops', nodes: ['execute_deployment'] },
  { label: 'Record verified result', nodes: ['record_result'] },
  { label: 'Return home, retrain & manage resources', nodes: ['return_home', 'retrain_army', 'manage_resources', 'repeat'] },
]

export function RaidTimeline({ live }: { live: ExecutionDetail }) {
  const ex = live.execution
  const results = ex.raid_results ?? []
  const byRaid = new Map(results.map(r => [r.raid, r]))
  const raidSteps = live.steps.filter(s => s.raid_number === ex.current_raid)
  const currentType = live.current_node?.type

  const phaseState = (nodes: string[]) => {
    if (currentType && nodes.includes(currentType)) return 'active'
    const steps = raidSteps.filter(s => nodes.includes(s.node_type))
    if (steps.length && steps.every(s => s.status === 'VERIFIED')) {
      // done only if the cursor already moved past this phase
      const last = PHASES.findIndex(p => p.nodes.includes(currentType ?? ''))
      const mine = PHASES.findIndex(p => p.nodes === nodes)
      return last === -1 || mine < last ? 'done' : 'todo'
    }
    return 'todo'
  }

  const finished = ex.status === 'COMPLETED'
  return (
    <div className="flex flex-col gap-2">
      {Array.from({ length: ex.total_raids }, (_, i) => i + 1).map(n => {
        const r = byRaid.get(n)
        if (r) {
          return (
            <article key={n} className="flex items-center justify-between gap-3 rounded-lg border border-ink-700 bg-ink-900 px-4 py-2.5 shadow-paper">
              <div className="flex min-w-0 items-center gap-3">
                <span className="font-mono text-[13px] tabular-nums text-slate-100">Raid {n}</span>
                <span className="truncate font-mono text-[11px] tabular-nums text-slate-400">
                  +{compactNumber(r.loot_gained?.gold)} gold · +{compactNumber(r.loot_gained?.elixir)} elixir · {r.destruction}%
                </span>
                <span className="flex">{[0, 1, 2].map(i => <Star key={i} size={12} className={i < r.stars ? 'fill-amber-400 text-amber-400' : 'text-ink-600'} />)}</span>
              </div>
              <span className={`stamp shrink-0 ${r.victory ? 'border-emerald-400 bg-emerald-900 text-emerald-300' : 'border-rose-400 bg-rose-900 text-rose-300'}`}>
                {r.victory ? 'DONE' : 'LOST'}
              </span>
            </article>
          )
        }
        if (n === ex.current_raid && !finished) {
          return (
            <article key={n} className="flex flex-col gap-2 rounded-lg border-2 border-clay bg-ink-900 p-4 shadow-paper">
              <header className="flex items-center justify-between gap-3">
                <span className="font-mono text-[13px] text-indigo-300">Raid {n} <span className="font-sans text-slate-400">· {live.simulator.loot?.base_id ?? 'searching'}</span></span>
                <span className="inline-flex items-center gap-1 rounded-full border border-clay/40 bg-indigo-900 px-2 py-0.5 text-[12px] font-medium text-indigo-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-clay" />{ex.status === 'RUNNING' ? 'In progress' : ex.status.replace(/_/g, ' ').toLowerCase()}
                </span>
              </header>
              <ul className="flex flex-col gap-1 border-t border-ink-700 pt-2">
                {PHASES.map(p => {
                  const st = phaseState(p.nodes)
                  const Icon = st === 'done' ? CheckCircle2 : st === 'active' ? CircleDot : Circle
                  const cls = st === 'done' ? 'text-emerald-300' : st === 'active' ? 'text-indigo-300 font-medium' : 'text-slate-500'
                  return <li key={p.label} className={`flex items-center gap-2 text-[13px] ${cls}`}><Icon size={15} />{p.label}</li>
                })}
              </ul>
            </article>
          )
        }
        return (
          <article key={n} className="flex items-center justify-between rounded-lg border border-ink-700 bg-ink-800 px-4 py-2">
            <span className="font-mono text-[11px] tabular-nums text-slate-400">Raid {n}</span>
            <span className="text-[12px] font-medium text-slate-400">{finished || ex.status === 'STOPPED' ? 'Not run' : 'Queued'}</span>
          </article>
        )
      })}
    </div>
  )
}

export function LootStrip({ live }: { live: ExecutionDetail }) {
  const ex = live.execution
  const results = ex.raid_results ?? []
  const sum = (k: 'gold' | 'elixir' | 'dark_elixir') => results.reduce((a, r) => a + (r.loot_gained?.[k] ?? 0), 0)
  const stars = results.reduce((a, r) => a + r.stars, 0)
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-2 rounded-lg border border-ink-700 bg-ink-900 px-5 py-3 shadow-paper">
      <div className="flex items-center gap-3">
        <span className="font-mono text-[13px] tabular-nums text-slate-100">{ex.raids_completed} / {ex.total_raids} raids</span>
        <div className="h-2 w-32 overflow-hidden rounded-full bg-ink-800">
          <div className="h-full rounded-full bg-clay transition-all duration-500" style={{ width: `${percent(ex.raids_completed, ex.total_raids)}%` }} />
        </div>
      </div>
      <div className="flex items-center gap-2 text-[12px]">
        <span className="text-slate-500">Total loot:</span>
        <span className="font-mono text-[13px] tabular-nums text-slate-100">+{compactNumber(sum('gold'))} gold · +{compactNumber(sum('elixir'))} elixir · +{compactNumber(sum('dark_elixir'))} DE</span>
      </div>
      <div className="flex items-center gap-2 text-[12px]">
        <span className="text-slate-500">Gems:</span>
        <span className="font-mono text-[13px] tabular-nums text-slate-100">{live.simulator.resources.gems}</span>
      </div>
      <div className="flex items-center gap-2 text-[12px]">
        <span className="text-slate-500">Elapsed:</span>
        <span className="font-mono text-[13px] tabular-nums text-slate-100">{duration(ex.started_at, ex.ended_at)}</span>
      </div>
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-900 px-2.5 py-1 font-mono text-[11px] text-emerald-300">
        <Star size={12} /> {stars} stars
      </span>
    </div>
  )
}
