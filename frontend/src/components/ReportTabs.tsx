// Reports extras: Replay (step through a recorded run), Compare (two runs side by side)
// and Analytics (recovery score across all runs).
import { useEffect, useMemo, useState } from 'react'
import { Pause, Play, SkipBack, SkipForward } from 'lucide-react'
import { api, errorMessage } from '../services/api'
import type { Analytics, AuditEntry, CheckpointT, ExecutionSummary, JournalStep, RecoveryEvent, RunReport } from '../types'
import { Badge, Empty, Panel } from './ui'
import { compactNumber, timeOf } from '../utils/format'

// ---------------------------------------------------------------- Replay
export function Replay({ runId }: { runId: string }) {
  const [data, setData] = useState<{ steps: JournalStep[]; recovery_events: RecoveryEvent[] } | null>(null)
  const [i, setI] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => { setData(null); setI(0); setPlaying(false); api.journal(runId).then(setData).catch(e => setErr(errorMessage(e))) }, [runId])
  const [cps, setCps] = useState<CheckpointT[]>([])
  useEffect(() => { api.checkpoints(runId).then(setCps).catch(() => setCps([])) }, [runId])
  const steps = data?.steps ?? []
  useEffect(() => {
    if (!playing) return
    const t = setInterval(() => setI(x => { if (x >= steps.length - 1) { setPlaying(false); return x } return x + 1 }), 450)
    return () => clearInterval(t)
  }, [playing, steps.length])

  if (err) return <Empty>{err}</Empty>
  if (!data) return <Empty>Loading the journal…</Empty>
  if (!steps.length) return <Empty>This run has no recorded steps.</Empty>
  const s = steps[i]
  const at = s.timestamp ? new Date(s.timestamp).getTime() : 0
  const eventsSoFar = data.recovery_events.filter(e => e.created_at && new Date(e.created_at).getTime() <= at + 500)
  const failedIdx = steps.map((x, k) => (['FAILED', 'UNKNOWN'].includes(x.status) || x.attempts > 1 ? k : -1)).filter(k => k >= 0)
  const ev = s.evidence as { verification?: string; simulator_event?: { event_id?: string } | null; observation?: Record<string, unknown> } | null

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn-ghost !px-2" onClick={() => setI(0)} aria-label="First step"><SkipBack size={14} /></button>
        <button className="btn-primary" onClick={() => setPlaying(p => !p)}>{playing ? <><Pause size={14} /> Pause</> : <><Play size={14} /> Replay</>}</button>
        <button className="btn-ghost !px-2" onClick={() => setI(x => Math.min(steps.length - 1, x + 1))} aria-label="Next step"><SkipForward size={14} /></button>
        {failedIdx.length > 0 && <button className="btn-warn" onClick={() => setI(failedIdx.find(k => k > i) ?? failedIdx[0])}>Jump to next problem step</button>}
        <span className="ml-auto font-pixel text-[11px] text-slate-400">step {i + 1}/{steps.length}</span>
      </div>
      <input type="range" min={0} max={steps.length - 1} value={i} onChange={e => { setPlaying(false); setI(Number(e.target.value)) }} className="w-full accent-[#E8301F]" />
      {cps.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-[13px]">
          <span className="label">Checkpoints</span>
          {cps.map(c => {
            const k = steps.findIndex(x => x.seq === c.step_seq)
            return <button key={c.id} className="btn-ghost !px-2 !py-0.5 !text-[11px]" onClick={() => { setPlaying(false); if (k >= 0) setI(k) }}
              title={`saved ${timeOf(c.created_at)}`}>💾 raid {c.raid}</button>
          })}
        </div>
      )}
      <div className="flex h-3 w-full overflow-hidden border border-ink-700">
        {steps.map((x, k) => (
          <span key={k} className="h-full flex-1" title={`${x.seq} ${x.node_key} ${x.status}`}
            style={{ background: k === i ? '#F7EEEB' : x.status === 'VERIFIED' ? (x.attempts > 1 ? '#FFB020' : '#2FB84F') : x.status === 'FAILED' ? '#8E5BFF' : '#FF3B4E', opacity: k <= i ? 1 : .25 }} />
        ))}
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <div className="panel p-4">
          <div className="flex items-center gap-2"><span className="font-display text-[13px] text-slate-100">#{s.seq} {s.node_key}</span><Badge value={s.status} /></div>
          <ul className="arrow-list mt-3 space-y-1 text-[13.5px] text-slate-300">
            <li>Raid {s.raid_number} · action <b>{s.action}</b> · attempts {s.attempts}</li>
            <li>Expected: {s.expected_result}</li>
            <li>Proof: {ev?.verification ?? '—'}</li>
            <li>Evidence event: <span className="font-mono text-[12px]">{ev?.simulator_event?.event_id ?? 'observation only'}</span></li>
            {s.error && <li className="text-amber-300">Note: {s.error}</li>}
          </ul>
          <p className="mt-2 font-mono text-[11px] text-slate-500">{s.idempotency_key} · {timeOf(s.timestamp)}</p>
        </div>
        <div className="panel p-4">
          <div className="label">Recovery decisions up to this point</div>
          {eventsSoFar.length === 0 ? <p className="mt-2 text-[13.5px] text-slate-500">None yet. Everything was verified normally.</p> : (
            <ul className="mt-2 max-h-48 space-y-2 overflow-auto">
              {eventsSoFar.slice(-6).reverse().map(e => (
                <li key={e.id} className="text-[13px]"><Badge value={e.decision} /> <span className="text-slate-300">{e.reason}</span></li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- Compare
export function Compare({ runs, first }: { runs: ExecutionSummary[]; first: RunReport }) {
  const others = runs.filter(r => r.id !== first.execution_id)
  const [otherId, setOtherId] = useState(others[0]?.id ?? '')
  const [other, setOther] = useState<RunReport | null>(null)
  useEffect(() => { if (otherId) api.report(otherId).then(setOther).catch(() => setOther(null)) }, [otherId])
  if (!others.length) return <Empty>Run at least two workflows to compare them.</Empty>

  const rows: [string, (r: RunReport) => string | number, 'high' | 'low' | null][] = [
    ['Status', r => r.status, null],
    ['Raids', r => `${r.raids_completed}/${r.total_raids}`, null],
    ['Victories', r => r.victories, 'high'],
    ['Stars', r => r.stars, 'high'],
    ['Avg destruction %', r => r.avg_destruction, 'high'],
    ['Gold', r => r.loot.gold, 'high'],
    ['Steps verified', r => `${r.steps_verified}/${r.steps_total}`, null],
    ['Recoveries (automatic)', r => r.recoveries_automatic, null],
    ['Needed a person', r => r.human_interventions, 'low'],
    ['Repeated actions', r => r.duplicate_actions, 'low'],
    ['Duration (s)', r => r.duration_seconds, 'low'],
  ]
  const better = (a: string | number, b: string | number, rule: 'high' | 'low' | null) =>
    rule && typeof a === 'number' && typeof b === 'number' && a !== b ? ((rule === 'high') === (a > b)) : false

  return (
    <div className="space-y-3">
      <label className="label flex items-center gap-2">Compare with
        <select className="input !w-auto" value={otherId} onChange={e => setOtherId(e.target.value)}>
          {others.map(r => <option key={r.id} value={r.id}>{r.workflow_name} · {r.id} · {r.status.toLowerCase()}</option>)}
        </select>
      </label>
      {!other ? <Empty>Loading…</Empty> : (
        <table className="w-full text-left text-[14px]">
          <thead className="font-pixel text-[10.5px] uppercase tracking-wider text-slate-500">
            <tr className="border-b border-ink-700"><th className="py-2">Metric</th><th>{first.execution_id}</th><th>{other.execution_id}</th></tr>
          </thead>
          <tbody>
            {rows.map(([label, f, rule]) => {
              const a = f(first), b = f(other)
              return (
                <tr key={label} className="border-b border-ink-800">
                  <td className="py-1.5 text-slate-400">{label}</td>
                  <td className={better(a, b, rule) ? 'text-emerald-300' : 'text-slate-200'}>{typeof a === 'number' && label === 'Gold' ? compactNumber(a) : a}</td>
                  <td className={better(b, a, rule) ? 'text-emerald-300' : 'text-slate-200'}>{typeof b === 'number' && label === 'Gold' ? compactNumber(b) : b}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
      {other && <DecisionDiff a={first} b={other} />}
    </div>
  )
}

function DecisionDiff({ a, b }: { a: RunReport; b: RunReport }) {
  const keys = Array.from(new Set([...Object.keys(a.decisions), ...Object.keys(b.decisions)]))
  if (!keys.length) return null
  return (
    <div className="flex flex-wrap gap-2 text-[13px]">
      <span className="label self-center">Decisions</span>
      {keys.map(k => <span key={k} className="border border-ink-700 px-2 py-0.5 text-slate-300">{k}: {a.decisions[k] ?? 0} vs {b.decisions[k] ?? 0}</span>)}
    </div>
  )
}

// ---------------------------------------------------------------- Analytics
export function AnalyticsView() {
  const [a, setA] = useState<Analytics | null>(null)
  useEffect(() => { api.analytics().then(setA).catch(() => {}) }, [])
  const maxRec = useMemo(() => Math.max(1, ...(a?.per_run ?? []).map(r => r.recoveries)), [a])
  if (!a) return <Empty>Loading analytics…</Empty>
  const ring = 2 * Math.PI * 42
  const color = a.recovery_score >= 90 ? '#2FB84F' : a.recovery_score >= 60 ? '#FFB020' : '#FF3B4E'
  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-[220px_1fr]">
        <div className="panel flex flex-col items-center p-4">
          <svg viewBox="0 0 100 100" className="h-36 w-36 -rotate-90">
            <circle cx="50" cy="50" r="42" fill="none" stroke="#2A0B0A" strokeWidth="10" />
            <circle cx="50" cy="50" r="42" fill="none" stroke={color} strokeWidth="10" strokeDasharray={ring} strokeDashoffset={ring * (1 - a.recovery_score / 100)} style={{ transition: 'stroke-dashoffset 1s' }} />
          </svg>
          <div className="-mt-[92px] mb-12 font-display text-[30px] font-black text-slate-100">{a.recovery_score}</div>
          <div className="label">Recovery score</div>
          <p className="mt-1 text-center text-[12.5px] text-slate-500">share of recoveries handled without a person, minus any repeated action</p>
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {[
            ['Recoveries', a.recoveries_total], ['Automatic', a.recoveries_automatic], ['Needed a person', a.recoveries_manual],
            ['Duplicates prevented', a.duplicates_prevented], ['Repeated actions', a.duplicate_actions], ['Failed steps', a.failed_steps],
            ['Avg recovery', `${a.avg_recovery_seconds}s`], ['Slowest recovery', `${a.max_recovery_seconds}s`],
            ['Plan B moves', a.plan_b_moves], ['Game restarts', a.game_restarts], ['Rollbacks', a.rollbacks], ['Runs', a.runs],
          ].map(([l, v]) => (
            <div key={String(l)} className="panel px-3 py-2.5"><div className="label">{l}</div><div className="mt-1 font-display text-[22px] font-extrabold text-slate-100">{v}</div></div>
          ))}
        </div>
      </div>
      <Panel title="Recoveries per run">
        {a.per_run.length === 0 ? <Empty>No runs yet</Empty> : (
          <div className="flex h-44 items-end gap-2">
            {a.per_run.map(r => (
              <div key={r.id} className="flex flex-1 flex-col items-center gap-1" title={`${r.name} · ${r.id}: ${r.recoveries} recoveries, ${r.manual} manual`}>
                <div className="flex w-full flex-col justify-end" style={{ height: 130 }}>
                  <div className="w-full bg-[#FFB020]" style={{ height: `${(r.manual / maxRec) * 100}%` }} />
                  <div className="w-full bg-[#E8301F]" style={{ height: `${((r.recoveries - r.manual) / maxRec) * 100}%` }} />
                </div>
                <span className="font-pixel text-[9.5px] text-slate-500">{r.raids}r</span>
              </div>
            ))}
          </div>
        )}
        <div className="mt-2 flex gap-4 text-[12.5px] text-slate-500"><span><span className="mr-1 inline-block h-2.5 w-2.5 bg-[#E8301F]" />automatic</span><span><span className="mr-1 inline-block h-2.5 w-2.5 bg-[#FFB020]" />needed a person</span></div>
      </Panel>
    </div>
  )
}

// ---------------------------------------------------------------- Audit log
const ACTOR_TONE: Record<string, string> = { operator: 'sky', system: 'violet', autopilot: 'green' }

export function AuditLog() {
  const [rows, setRows] = useState<AuditEntry[] | null>(null)
  const [actor, setActor] = useState('')
  useEffect(() => {
    const load = () => api.audit(actor).then(setRows).catch(() => setRows([]))
    load()
    const t = setInterval(load, 4000)
    return () => clearInterval(t)
  }, [actor])
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="label">Who</span>
        {[['', 'Everyone'], ['operator', 'People'], ['system', 'RaidOS safety'], ['autopilot', 'Autopilot']].map(([k, l]) => (
          <button key={k} onClick={() => setActor(k)} className={actor === k ? 'btn-primary !py-1' : 'btn-ghost !py-1'}>{l}</button>
        ))}
        <span className="ml-auto text-[13px] text-slate-500">Every state-changing request and every automatic safety action, newest first</span>
      </div>
      {!rows ? <Empty>Loading…</Empty> : rows.length === 0 ? <Empty>No entries yet.</Empty> : (
        <div className="max-h-[560px] overflow-auto border border-ink-700">
          <table className="w-full text-left text-[13.5px]">
            <thead className="sticky top-0 bg-ink-900 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr className="border-b border-ink-700"><th className="px-3 py-2">When</th><th>Who</th><th>Action</th><th>Target</th><th>Result</th><th className="pr-3">Details</th></tr>
            </thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.id} className="border-b border-ink-800">
                  <td className="whitespace-nowrap px-3 py-1.5 font-mono text-[12px] text-slate-400">{timeOf(r.created_at)}</td>
                  <td><Badge value={r.actor} tone={ACTOR_TONE[r.actor] ?? 'gray'} dot={false} /></td>
                  <td className="font-mono text-[12.5px] text-slate-200">{r.action}</td>
                  <td className="font-mono text-[12px] text-slate-400">{r.target ?? '—'}</td>
                  <td><Badge value={r.outcome === 'ok' ? 'OK' : 'REJECTED'} tone={r.outcome === 'ok' ? 'green' : 'red'} dot={false} /></td>
                  <td className="max-w-[320px] truncate pr-3 text-[12px] text-slate-500" title={JSON.stringify(r.detail)}>
                    {Object.entries(r.detail).filter(([, v]) => v !== null && v !== undefined && v !== '').map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') || '—' : String(v)}`).join(' · ')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
