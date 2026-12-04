// Chaos Lab: deterministic failure injection with recovery reports.
import { useCallback, useEffect, useState } from 'react'
import {
  AlertOctagon, CheckCircle2, Clock, FlaskConical, GitCompareArrows, HelpCircle, MessageSquareWarning, PlayCircle,
  Power, ServerCrash, Shuffle, SlidersHorizontal, TrendingDown, WifiOff, XCircle, Zap,
} from 'lucide-react'
import { api, errorMessage } from '../services/api'
import { useLive } from '../context/LiveContext'
import { useToast } from '../context/ToastContext'
import type { ChaosTest } from '../types'
import { Badge, Empty, PageHeader, Panel } from '../components/ui'
import { dateTimeOf, humanize } from '../utils/format'

const FAILURES = [
  { type: 'network_disconnect', label: 'Internet disconnection', icon: WifiOff },
  { type: 'backend_restart', label: 'Backend restart', icon: ServerCrash },
  { type: 'worker_interruption', label: 'Worker interruption', icon: Power },
  { type: 'delayed_response', label: 'Delayed response', icon: Clock },
  { type: 'unexpected_popup', label: 'Unexpected popup', icon: MessageSquareWarning },
  { type: 'low_loot', label: 'Low-loot base', icon: TrendingDown },
  { type: 'unknown_state', label: 'Unknown simulator state', icon: HelpCircle },
  { type: 'conflicting_journal', label: 'Conflicting journal record', icon: GitCompareArrows },
  { type: 'deploy_rejected', label: 'Deployment rejected → Plan B', icon: Shuffle },
  { type: 'dry_spell', label: 'Dry spell → adaptive threshold', icon: SlidersHorizontal },
]

export default function ChaosLab() {
  const { live, isActive, refresh } = useLive()
  const toast = useToast()
  const [descriptions, setDescriptions] = useState<Record<string, string>>({})
  const [selected, setSelected] = useState<ChaosTest | null>(null)
  const [history, setHistory] = useState<ChaosTest[]>([])
  const [running, setRunning] = useState<string | null>(null)

  const loadHistory = useCallback(() => api.chaosHistory().then(setHistory).catch(() => {}), [])
  useEffect(() => {
    api.chaosScenarios().then(list => setDescriptions(Object.fromEntries(list.map(s => [s.chaos_type, s.description])))).catch(() => {})
    loadHistory()
  }, [loadHistory])

  const replay = async (type: string) => {
    setRunning(type)
    try {
      const t = await api.chaosReplay(type)
      setSelected(t)
      toast(`${humanize(type)}: ${t.passed ? 'recovered correctly' : 'check report'}`, t.passed ? 'success' : 'warn')
      loadHistory()
    } catch (e) { toast(errorMessage(e), 'error') } finally { setRunning(null) }
  }

  const replayAll = async () => {
    setRunning('all')
    try {
      const r = await api.chaosReplayAll()
      toast(`Chaos suite: ${r.passed}/${r.total} scenarios recovered correctly`, r.passed === r.total ? 'success' : 'warn')
      setSelected(r.results[0] ?? null)
      loadHistory()
    } catch (e) { toast(errorMessage(e), 'error') } finally { setRunning(null) }
  }

  const injectLive = async (type: string) => {
    if (!live) return
    try {
      const r = await api.chaosInjectLive(type, live.execution.id)
      toast(r.message, 'warn')
      refresh(); loadHistory()
    } catch (e) { toast(errorMessage(e), 'error') }
  }

  const replays = history.filter(h => h.mode === 'replay')
  const passed = replays.filter(h => h.passed).length

  return (
    <div>
      <PageHeader title="Chaos Lab"
        subtitle="Every replay builds a fresh simulator with a fixed seed, runs a 3-raid workflow, injects the failure during raid 2 and lets RaidOS recover. Same input, same result - every time."
        actions={<button className="btn-primary" onClick={replayAll} disabled={running !== null}><Zap size={14} /> {running === 'all' ? 'Running suite…' : 'Run full chaos suite'}</button>} />

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {FAILURES.map(f => {
          const Icon = f.icon
          const last = replays.find(h => h.chaos_type === f.type)
          return (
            <div key={f.type} className="panel flex flex-col p-4">
              <div className="flex items-center gap-2">
                <span className="grid h-8 w-8 place-items-center rounded-lg bg-rose-500/10 text-rose-300"><Icon size={16} /></span>
                <span className="text-[13.5px] font-semibold text-slate-100">{f.label}</span>
                {last && <span className="ml-auto">{last.passed ? <CheckCircle2 size={16} className="text-emerald-400" /> : <XCircle size={16} className="text-rose-400" />}</span>}
              </div>
              <p className="mt-2 flex-1 text-[12px] leading-relaxed text-slate-400">{descriptions[f.type]}</p>
              <div className="mt-3 flex gap-1.5">
                <button className="btn-ghost flex-1" disabled={running !== null} onClick={() => replay(f.type)}>
                  <PlayCircle size={14} /> {running === f.type ? 'Replaying…' : 'Replay'}
                </button>
                <button className="btn-warn" disabled={!isActive} title={isActive ? 'Inject into the live execution' : 'Start a workflow to inject live'}
                  onClick={() => injectLive(f.type)}>Inject live</button>
              </div>
            </div>
          )
        })}
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-5">
        <Panel title="Recovery report" icon={<FlaskConical size={15} />} className="xl:col-span-3">
          {!selected ? <Empty>Replay a failure to see its report</Empty> : <Report test={selected} />}
        </Panel>
        <Panel title="Test report" className="xl:col-span-2" bodyClass="p-0"
          actions={<span className="text-[12px] text-slate-400"><b className="text-emerald-300">{passed}</b> passed · <b className={replays.length - passed ? 'text-rose-300' : 'text-slate-300'}>{replays.length - passed}</b> failed</span>}>
          {history.length === 0 ? <div className="p-4"><Empty>No chaos tests yet</Empty></div> : (
            <div className="max-h-[560px] overflow-auto">
              <table className="w-full text-left text-[12.5px]">
                <thead className="sticky top-0 bg-ink-900 text-[11px] uppercase tracking-wider text-slate-500">
                  <tr className="border-b border-ink-700"><th className="px-3 py-2 font-medium">Failure</th><th className="font-medium">Mode</th><th className="font-medium">Decision</th><th className="font-medium">Repeated</th><th className="pr-3 font-medium">Result</th></tr>
                </thead>
                <tbody>
                  {history.map(h => (
                    <tr key={h.id} onClick={() => h.mode === 'replay' && setSelected(h)} className={`border-b border-ink-800 ${h.mode === 'replay' ? 'cursor-pointer hover:bg-ink-800/60' : ''} ${selected?.id === h.id ? 'bg-ink-800/60' : ''}`}>
                      <td className="px-3 py-1.5 text-slate-200">{humanize(h.chaos_type)}<div className="text-[10.5px] text-slate-500">{dateTimeOf(h.created_at)}</div></td>
                      <td><Badge value={h.mode.toUpperCase()} tone={h.mode === 'live' ? 'orange' : 'violet'} dot={false} /></td>
                      <td>{h.report.recovery_decision ? <Badge value={h.report.recovery_decision} /> : '—'}</td>
                      <td>{h.mode === 'replay' ? (h.report.action_repeated ? <span className="text-rose-300">yes</span> : <span className="text-emerald-300">no</span>) : '—'}</td>
                      <td className="pr-3">{h.mode === 'replay' ? <Badge value={h.passed ? 'PASSED' : 'FAILED'} /> : <span className="text-[11px] text-slate-500">injected</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>
    </div>
  )
}

function Report({ test }: { test: ChaosTest }) {
  const r = test.report
  const saved = r.last_saved_state as { step?: Record<string, unknown> | null; execution_status?: string; raids_completed?: number } | null
  const obs = r.observed_state as Record<string, unknown> | null
  return (
    <div className="space-y-4 text-[13px]">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-display text-lg font-semibold text-slate-100">{humanize(r.failure_type)}</span>
        <Badge value={test.passed ? 'RECOVERED CORRECTLY' : 'CHECK FAILED'} tone={test.passed ? 'green' : 'red'} />
        <span className="ml-auto mono text-slate-500">{r.execution_id}</span>
      </div>
      <p className="text-slate-400">{r.description}</p>

      <div className="grid gap-3 md:grid-cols-2">
        <Box title="Last saved execution state">
          <Line k="Injected at">raid {r.injected_at?.raid} · {r.injected_at?.node}</Line>
          <Line k="Journal step">{String(saved?.step?.node ?? '—')} <Badge value={String(saved?.step?.status ?? '—')} /></Line>
          <Line k="Execution">{saved?.execution_status}</Line>
          <Line k="Raids done">{saved?.raids_completed}</Line>
        </Box>
        <Box title="Observed simulator state">
          <Line k="Screen"><Badge value={String(obs?.display_state ?? '—')} /></Line>
          <Line k="Session">{String(obs?.session_status ?? '—')}</Line>
          <Line k="Battle">{String(obs?.battle_id ?? '—')}</Line>
          <Line k="Network">{obs?.network_up === false ? <span className="text-rose-300">down</span> : 'up'}</Line>
        </Box>
      </div>

      <Box title="Reconciliation result">
        {r.reconciliation.length === 0 ? <div className="text-slate-500">No recovery needed - handled by normal workflow branching.</div> : (
          <ol className="space-y-1.5">
            {r.reconciliation.map((e, i) => (
              <li key={i} className="flex gap-2">
                <span className="shrink-0"><Badge value={e.decision} /></span>
                <span className="text-slate-300"><span className="mono text-slate-500">[{e.scope === 'GAME_SESSION' ? 'session' : 'workflow'}:{e.trigger}]</span> {e.reason}</span>
              </li>
            ))}
          </ol>
        )}
      </Box>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Mini label="Recovery decision"><Badge value={r.recovery_decision} /></Mini>
        <Mini label="Action repeated?">{r.action_repeated ? <span className="text-rose-300">YES ({r.duplicate_keys.length})</span> : <span className="text-emerald-300">No duplicates</span>}</Mini>
        <Mini label="Deployments / raids">{r.deploy_count} / {r.raids_completed}</Mini>
        <Mini label="Final result"><Badge value={r.final_status} /></Mini>
      </div>
      {r.safe_retries > 0 && <p className="text-[12px] text-amber-300/90">{r.safe_retries} safe retry - the simulator proved the action had NOT been applied, so it was sent once with the same idempotency key.</p>}

      <Box title="Checks">
        <ul className="grid gap-1 md:grid-cols-2">
          {Object.entries(r.checks).map(([k, v]) => (
            <li key={k} className="flex items-center gap-1.5">{v ? <CheckCircle2 size={14} className="text-emerald-400" /> : <AlertOctagon size={14} className="text-rose-400" />}<span className="text-slate-300">{humanize(k)}</span></li>
          ))}
        </ul>
        {r.notes.length > 0 && <ul className="mt-2 list-disc space-y-0.5 pl-4 text-[12px] text-slate-400">{r.notes.map(n => <li key={n}>{n}</li>)}</ul>}
      </Box>
    </div>
  )
}

const Box = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <div className="rounded-lg border border-ink-700 bg-ink-850/50 p-3"><div className="label mb-2">{title}</div>{children}</div>
)
const Line = ({ k, children }: { k: string; children: React.ReactNode }) => (
  <div className="flex items-center justify-between gap-2 py-0.5"><span className="text-slate-500">{k}</span><span className="text-slate-200">{children}</span></div>
)
const Mini = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="rounded-lg border border-ink-700 bg-ink-850/50 p-3"><div className="label mb-1.5">{label}</div><div className="text-[13px]">{children}</div></div>
)
