// Reports: every run with an illustrated report card (loot chart, stars,
// automation value, recovery timeline) and the full proof-carrying journal.
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { BookOpen, RefreshCw, Star } from 'lucide-react'
import { api, errorMessage } from '../services/api'
import type { ExecutionSummary, RunReport } from '../types'
import { Badge, Empty, Panel } from '../components/ui'
import { JournalModal } from '../components/Journal'
import { AnalyticsView, AuditLog, Compare, Replay } from '../components/ReportTabs'
import { MascotSays } from '../components/art/Mascot'
import { compactNumber, dateTimeOf } from '../utils/format'

const DECISION_EMOJI: Record<string, string> = { RESUME: '▶️', COMPLETE: '✅', RETRY: '🔁', VERIFY: '🔍', PAUSE: '✋', REROUTE: '↪️', WAIT: '⏳' }

export default function History() {
  const [rows, setRows] = useState<ExecutionSummary[]>([])
  const [error, setError] = useState('')
  const [params, setParams] = useSearchParams()
  const [report, setReport] = useState<RunReport | null>(null)
  const [journalFor, setJournalFor] = useState<string | null>(null)
  const [tab, setTab] = useState<'report' | 'replay' | 'compare' | 'analytics' | 'audit'>('report')
  const selected = params.get('run') ?? rows[0]?.id ?? null

  const load = () => api.executions().then(r => { setRows(r); setError('') }).catch(e => setError(errorMessage(e)))
  useEffect(() => { load() }, [])
  useEffect(() => {
    if (!selected) return
    setReport(null)
    api.report(selected).then(setReport).catch(e => setError(errorMessage(e)))
  }, [selected])

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[26px] font-semibold text-slate-100">Reports</h1>
          <p className="text-sm text-slate-500">Every run, pinned to the workflow version it used, with proof for every step.</p>
        </div>
        <button className="btn-ghost" onClick={load}><RefreshCw size={14} /> Refresh</button>
      </div>
      {error && <div className="text-sm text-rose-300">{error}</div>}

      <div className="grid gap-4 xl:grid-cols-[320px_1fr]">
        <Panel title="Runs" icon={<span>📜</span>} bodyClass="max-h-[78vh] overflow-auto p-2">
          {rows.length === 0 ? <Empty>No runs yet</Empty> : (
            <ul className="space-y-1.5">
              {rows.map(r => (
                <li key={r.id}>
                  <button onClick={() => setParams({ run: r.id })}
                    className={`w-full rounded-sm border px-3 py-2 text-left transition ${selected === r.id ? 'border-clay bg-indigo-900' : 'border-ink-700 bg-ink-900 hover:bg-ink-800'}`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[13px] font-semibold text-slate-100">{r.workflow_name}</span>
                      <Badge value={r.status} />
                    </div>
                    <div className="mt-0.5 flex justify-between font-mono text-[11px] text-slate-500">
                      <span>{r.raids_completed}/{r.total_raids} raids · {r.recovery_count} rec.</span><span>v{r.version_number}</span>
                    </div>
                    <div className="text-[11px] text-slate-500">{dateTimeOf(r.started_at)}</div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <div>
          <div className="mb-3 flex flex-wrap gap-1 border-b border-ink-700">
            {([['report', 'Run report'], ['replay', 'Replay'], ['compare', 'Compare'], ['analytics', 'Analytics'], ['audit', 'Audit log']] as const).map(([k, l]) => (
              <button key={k} onClick={() => setTab(k)} className={`relative px-3 py-2 font-pixel text-[11.5px] uppercase tracking-wider ${tab === k ? 'text-slate-100' : 'text-slate-500 hover:text-slate-200'}`}>
                {l}{tab === k && <span className="absolute -bottom-px left-2 right-2 h-[2px] bg-[#E8301F]" />}
              </button>
            ))}
          </div>
          {tab === 'audit' ? <AuditLog /> : tab === 'analytics' ? <AnalyticsView /> : !selected ? <Panel><Empty>Pick a run</Empty></Panel> : !report ? <Panel><Empty>Loading report…</Empty></Panel> : (
            tab === 'replay' ? <Replay runId={selected} /> :
            tab === 'compare' ? <Compare runs={rows} first={report} /> :
            <ReportCard r={report} onJournal={() => setJournalFor(report.execution_id)} />
          )}
        </div>
      </div>
      {journalFor && <JournalModal executionId={journalFor} onClose={() => setJournalFor(null)} />}
    </div>
  )
}

function ReportCard({ r, onJournal }: { r: RunReport; onJournal: () => void }) {
  const mins = Math.floor(r.duration_seconds / 60)
  const secs = r.duration_seconds % 60
  const verdict = r.status === 'COMPLETED'
    ? (r.duplicate_actions === 0 ? 'celebrate' : 'worried')
    : r.status === 'PAUSED' ? 'thinking' : 'happy'
  return (
    <div className="space-y-4">
      <div className="panel flex flex-wrap items-center gap-4 p-4">
        <MascotSays mood={verdict} size={66} tone={r.duplicate_actions === 0 ? 'green' : 'red'}>
          <b>{r.workflow_name}</b> · v{r.version_number} · <span className="font-mono text-[12px]">{r.execution_id}</span><br />
          {r.raids_completed}/{r.total_raids} raids, {r.recoveries_automatic} problems fixed on my own,{' '}
          {r.human_interventions ? `${r.human_interventions} needed a person` : 'no human help needed'}, and{' '}
          <b>{r.duplicate_actions === 0 ? 'zero repeated actions' : `${r.duplicate_actions} repeated actions`}</b>.
        </MascotSays>
        <button className="btn-ghost ml-auto" onClick={onJournal}><BookOpen size={14} /> Open full journal</button>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
        {[
          ['⚔️', 'Raids', `${r.raids_completed}/${r.total_raids}`],
          ['🏆', 'Victories', r.victories],
          ['⭐', 'Stars', r.stars],
          ['💥', 'Avg destruction', `${r.avg_destruction}%`],
          ['🪙', 'Gold', compactNumber(r.loot.gold)],
          ['🧪', 'Elixir', compactNumber(r.loot.elixir)],
          ['⏱️', 'Duration', `${mins}m ${secs}s`],
          ['🙌', 'Time saved', `${r.manual_minutes_saved}m`],
        ].map(([e, l, v]) => (
          <div key={String(l)} className="panel px-3 py-2.5 text-center">
            <div className="text-[22px]">{e}</div>
            <div className="font-display text-[19px] font-bold tabular-nums text-slate-100">{v}</div>
            <div className="text-[11px] text-slate-500">{l}</div>
          </div>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-5">
        <Panel title="Loot per raid" icon={<span>📊</span>} className="xl:col-span-3">
          {r.raids.length === 0 ? <Empty>No finished raids in this run</Empty> : <LootChart raids={r.raids} />}
        </Panel>
        <Panel title="Automation value" icon={<span>🤖</span>} className="xl:col-span-2">
          <div className="space-y-2.5">
            <Meter emoji="🛟" label="Fixed automatically" value={r.recoveries_automatic} tone="bg-emerald-400" max={Math.max(1, r.recoveries_automatic + r.human_interventions)} />
            <Meter emoji="🙋" label="Needed a person" value={r.human_interventions} tone="bg-amber-400" max={Math.max(1, r.recoveries_automatic + r.human_interventions)} />
            <Meter emoji="✅" label="Steps proven (verified)" value={r.steps_verified} tone="bg-clay" max={Math.max(1, r.steps_total)} suffix={`/${r.steps_total}`} />
            <div className={`rounded-lg px-3 py-2 text-[13px] font-semibold ${r.duplicate_actions === 0 ? 'bg-emerald-900 text-emerald-300' : 'bg-rose-900 text-rose-300'}`}>
              🛡️ Repeated actions: {r.duplicate_actions}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {Object.entries(r.decisions).map(([d, n]) => <span key={d} className="rounded-full border border-ink-600 bg-ink-900 px-2 py-0.5 text-[12px] text-slate-300">{DECISION_EMOJI[d] ?? '•'} {d} ×{n}</span>)}
            </div>
          </div>
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="Raids" icon={<span>⚔️</span>} bodyClass="max-h-[360px] overflow-auto p-3">
          {r.raids.length === 0 ? <Empty>No finished raids</Empty> : (
            <ul className="space-y-1.5">
              {r.raids.map(x => (
                <li key={x.raid} className="flex items-center gap-3 rounded-lg border border-ink-700 bg-ink-900 px-3 py-2 text-[12.5px]">
                  <span className="font-mono text-slate-100">Raid {x.raid}</span>
                  <span className="flex">{[0, 1, 2].map(i => <Star key={i} size={13} className={i < x.stars ? 'fill-amber-400 text-amber-400' : 'text-ink-600'} />)}</span>
                  <span className="text-slate-400">{x.destruction}%</span>
                  <span className="ml-auto font-mono text-[11.5px] text-slate-400">+{compactNumber(x.loot_gained.gold)} gold · +{compactNumber(x.loot_gained.elixir)} elixir</span>
                  <span className={`stamp ${x.victory ? 'border-emerald-400 bg-emerald-900 text-emerald-300' : 'border-rose-400 bg-rose-900 text-rose-300'}`}>{x.victory ? 'WIN' : 'LOSS'}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Recovery timeline" icon={<span>🛟</span>} bodyClass="max-h-[360px] overflow-auto p-3">
          {r.events.length === 0 ? <Empty>Nothing went wrong in this run 🎉</Empty> : (
            <ol className="relative space-y-3 border-l-2 border-dashed border-ink-600 pl-5">
              {r.events.map((e, i) => (
                <li key={i} className="relative">
                  <span className="absolute -left-[30px] top-0 grid h-6 w-6 place-items-center rounded-full border-2 border-ink-600 bg-ink-900 text-[12px]">{DECISION_EMOJI[e.decision] ?? '•'}</span>
                  <div className="flex flex-wrap items-center gap-2"><Badge value={e.decision} /><span className="font-mono text-[11px] text-slate-500">{e.trigger.replace(/_/g, ' ')} · {dateTimeOf(e.created_at)}</span></div>
                  <p className="mt-0.5 text-[12.5px] leading-snug text-slate-300">{e.reason}</p>
                </li>
              ))}
            </ol>
          )}
        </Panel>
      </div>
    </div>
  )
}

function Meter({ emoji, label, value, max, tone, suffix = '' }: { emoji: string; label: string; value: number; max: number; tone: string; suffix?: string }) {
  return (
    <div>
      <div className="flex justify-between text-[12.5px]"><span className="text-slate-300">{emoji} {label}</span><b className="font-mono text-slate-100">{value}{suffix}</b></div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-ink-800"><div className={`h-full rounded-full ${tone}`} style={{ width: `${Math.min(100, (value / max) * 100)}%` }} /></div>
    </div>
  )
}

function LootChart({ raids }: { raids: RunReport['raids'] }) {
  const max = Math.max(...raids.map(r => r.loot_gained.gold + r.loot_gained.elixir), 1)
  const W = 560, H = 210, pad = 30
  const bw = Math.min(42, (W - pad * 2) / raids.length - 10)
  return (
    <div className="overflow-x-auto">
      <svg viewBox={`0 0 ${W} ${H + 30}`} className="w-full min-w-[420px]" role="img" aria-label="Loot gained per raid">
        {[0.25, 0.5, 0.75, 1].map(f => (
          <g key={f}>
            <line x1={pad} x2={W - 8} y1={H - (H - 20) * f} y2={H - (H - 20) * f} stroke="#EEF4FF" />
            <text x={pad - 6} y={H - (H - 20) * f} textAnchor="end" dominantBaseline="central" fontSize={10} fill="#56668F">{compactNumber(max * f)}</text>
          </g>
        ))}
        <line x1={pad} x2={W - 8} y1={H} y2={H} stroke="#B9CCEC" />
        {raids.map((r, i) => {
          const x = pad + 10 + i * ((W - pad * 2) / raids.length)
          const gh = ((H - 20) * r.loot_gained.gold) / max
          const eh = ((H - 20) * r.loot_gained.elixir) / max
          return (
            <g key={r.raid}>
              <title>{`Raid ${r.raid}: ${compactNumber(r.loot_gained.gold)} gold, ${compactNumber(r.loot_gained.elixir)} elixir`}</title>
              <rect x={x} y={H - gh} width={bw} height={gh} rx={3} fill="#FFC21A">
                <animate attributeName="height" from="0" to={gh} dur=".6s" fill="freeze" />
                <animate attributeName="y" from={H} to={H - gh} dur=".6s" fill="freeze" />
              </rect>
              <rect x={x} y={H - gh - eh} width={bw} height={eh} rx={3} fill="#B05BFF" opacity={0.85}>
                <animate attributeName="y" from={H} to={H - gh - eh} dur=".8s" fill="freeze" />
              </rect>
              <text x={x + bw / 2} y={H + 14} textAnchor="middle" fontSize={10.5} fill="#56668F">R{r.raid}</text>
              <text x={x + bw / 2} y={H + 26} textAnchor="middle" fontSize={10} fill="#FFC21A">{'★'.repeat(r.stars)}</text>
            </g>
          )
        })}
      </svg>
      <div className="mt-1 flex gap-4 text-[11.5px] text-slate-500"><span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-[#FFC21A]" />gold</span><span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-[#B05BFF]" />elixir</span></div>
    </div>
  )
}
