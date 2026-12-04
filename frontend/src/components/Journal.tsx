// Journal views: step table, live log, recovery event list and a journal modal.
import { Fragment, useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronRight, ShieldCheck, X } from 'lucide-react'
import type { JournalStep, LogLine, RecoveryEvent } from '../types'
import { api, errorMessage } from '../services/api'
import { timeOf } from '../utils/format'
import { Badge, Empty } from './ui'

export function StepTable({ steps, max = 60 }: { steps: JournalStep[]; max?: number }) {
  const [open, setOpen] = useState<string | null>(null)
  const rows = steps.slice(-max).reverse()
  if (!rows.length) return <Empty>No journal entries yet</Empty>
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-[12.5px]">
        <thead className="text-[11px] uppercase tracking-wider text-slate-500">
          <tr className="border-b border-ink-700">
            <th className="py-2 pl-2 pr-2 font-medium">#</th>
            <th className="px-2 font-medium">Raid</th>
            <th className="px-2 font-medium">Step</th>
            <th className="px-2 font-medium">Action</th>
            <th className="px-2 font-medium">Status</th>
            <th className="px-2 font-medium">Idempotency key</th>
            <th className="px-2 font-medium">Time</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(s => (
            <Fragment key={s.step_id}>
              <tr onClick={() => setOpen(open === s.step_id ? null : s.step_id)}
                className="cursor-pointer border-b border-ink-800 hover:bg-ink-800/60">
                <td className="py-1.5 pl-2 pr-2 text-slate-500">
                  <span className="inline-flex items-center gap-1">{open === s.step_id ? <ChevronDown size={12} /> : <ChevronRight size={12} />}{s.seq}</span>
                </td>
                <td className="px-2 text-slate-400">{s.raid_number}</td>
                <td className="px-2 text-slate-200">{s.node_key}</td>
                <td className="px-2 mono text-slate-400">{s.action}</td>
                <td className="px-2"><Badge value={s.status} /></td>
                <td className="px-2 mono max-w-[220px] truncate text-slate-500" title={s.idempotency_key}>{s.idempotency_key.split(':').slice(1).join(':')}</td>
                <td className="px-2 text-slate-500">{timeOf(s.timestamp)}</td>
              </tr>
              {open === s.step_id && (
                <tr className="border-b border-ink-800 bg-ink-850/80">
                  <td colSpan={7} className="px-4 py-3"><StepProof step={s} /></td>
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function StepProof({ step }: { step: JournalStep }) {
  const ev = step.evidence as { simulator_event?: { event_id?: string } | null; verification?: string; branch?: string } | null
  return (
    <div className="grid gap-3 text-[12px] md:grid-cols-2">
      <div className="space-y-1">
        <div><span className="text-slate-500">Step ID </span><span className="mono text-slate-300">{step.step_id}</span></div>
        <div><span className="text-slate-500">Precondition </span><span className="text-slate-300">{step.precondition}</span></div>
        <div><span className="text-slate-500">Expected </span><span className="text-slate-300">{step.expected_result}</span></div>
        <div><span className="text-slate-500">Verification rule </span><span className="text-slate-300">{step.verification_rule}</span></div>
        <div><span className="text-slate-500">Retry policy </span><span className="text-slate-300">{step.retry_policy}</span> · <span className="text-slate-500">attempts</span> {step.attempts}</div>
      </div>
      <div className="space-y-1">
        <div className="flex items-center gap-1.5 text-emerald-300"><ShieldCheck size={13} /> Proof</div>
        <div><span className="text-slate-500">Evidence event </span><span className="mono text-slate-300">{ev?.simulator_event?.event_id ?? (ev?.branch ? `branch: ${ev.branch}` : 'observation only')}</span></div>
        <div><span className="text-slate-500">Verification </span><span className="text-slate-300">{ev?.verification ?? '—'}</span></div>
        <div><span className="text-slate-500">Key </span><span className="mono break-all text-slate-400">{step.idempotency_key}</span></div>
        {step.error && <div className="text-amber-300">{step.error}</div>}
      </div>
    </div>
  )
}

export function LogView({ logs, height = 'h-72' }: { logs: LogLine[]; height?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { ref.current?.scrollTo({ top: ref.current.scrollHeight }) }, [logs.length])
  const color: Record<string, string> = { success: 'text-emerald-300', warn: 'text-amber-300', error: 'text-rose-300', info: 'text-slate-300' }
  return (
    <div ref={ref} className={`${height} overflow-auto rounded-lg bg-ink-950/80 p-3 font-mono text-[11.5px] leading-relaxed`}>
      {logs.length === 0 && <div className="text-slate-600">waiting for events…</div>}
      {logs.map(l => (
        <div key={l.id} className="flex gap-2">
          <span className="shrink-0 text-slate-600">{timeOf(l.created_at)}</span>
          <span className={color[l.level] ?? 'text-slate-300'}>{l.message}</span>
        </div>
      ))}
    </div>
  )
}

export function RecoveryList({ events, empty = 'No recovery events yet' }: { events: RecoveryEvent[]; empty?: string }) {
  if (!events.length) return <Empty>{empty}</Empty>
  return (
    <ul className="space-y-2">
      {events.map(e => (
        <li key={e.id} className="rounded-lg border border-ink-700 bg-ink-850/60 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge value={e.decision} />
            <Badge value={e.scope === 'GAME_SESSION' ? 'GAME SESSION' : 'WORKFLOW'} tone={e.scope === 'GAME_SESSION' ? 'sky' : 'violet'} dot={false} />
            <span className="mono text-slate-400">{e.trigger}</span>
            {e.action_repeated && <Badge value="SAFE RETRY" tone="orange" dot={false} />}
            <span className="ml-auto text-[11px] text-slate-500">{timeOf(e.created_at)}</span>
          </div>
          <p className="mt-1.5 text-[12.5px] text-slate-300">{e.reason}</p>
        </li>
      ))}
    </ul>
  )
}

export function JournalModal({ executionId, onClose }: { executionId: string; onClose: () => void }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof api.journal>> | null>(null)
  const [error, setError] = useState('')
  const [tab, setTab] = useState<'steps' | 'recovery'>('steps')
  useEffect(() => { api.journal(executionId).then(setData).catch(e => setError(errorMessage(e))) }, [executionId])
  const ex = data?.execution
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-6 backdrop-blur-sm" onClick={onClose}>
      <div className="panel flex max-h-[88vh] w-full max-w-5xl flex-col bg-ink-900" onClick={e => e.stopPropagation()}>
        <div className="panel-head">
          <div>
            <div className="panel-title">Execution journal <span className="mono text-slate-500">{executionId}</span></div>
            {ex && <div className="mt-0.5 text-xs text-slate-500">{ex.workflow_name} · v{ex.version_number} · {ex.raids_completed}/{ex.total_raids} raids · {ex.recovery_count} recovery events</div>}
          </div>
          <div className="flex items-center gap-2">
            {ex && <Badge value={ex.status} />}
            <button className="btn-ghost !p-1.5" onClick={onClose}><X size={15} /></button>
          </div>
        </div>
        <div className="flex gap-1 border-b border-ink-700 px-4 pt-2">
          {(['steps', 'recovery'] as const).map(t => (
            <button key={t} onClick={() => setTab(t)} className={`rounded-t-md px-3 py-1.5 text-[13px] ${tab === t ? 'bg-ink-800 text-slate-100' : 'text-slate-500 hover:text-slate-300'}`}>
              {t === 'steps' ? `Steps (${data?.steps.length ?? 0})` : `Recovery report (${data?.recovery_events.length ?? 0})`}
            </button>
          ))}
        </div>
        <div className="min-h-0 flex-1 overflow-auto p-4">
          {error && <div className="text-rose-300">{error}</div>}
          {!data && !error && <div className="text-slate-500">Loading…</div>}
          {data && tab === 'steps' && <StepTable steps={data.steps} max={5000} />}
          {data && tab === 'recovery' && <RecoveryList events={[...data.recovery_events].reverse()} empty="This execution never needed recovery" />}
        </div>
      </div>
    </div>
  )
}
