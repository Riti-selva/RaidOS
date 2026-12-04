// Safety Drills: real-world failure scenarios with cartoon cards and a
// comic-strip output built from the real (deterministic) test report.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { CheckCircle2, PlayCircle, XCircle, Zap } from 'lucide-react'
import { api, errorMessage } from '../services/api'
import { useLive } from '../context/LiveContext'
import { useToast } from '../context/ToastContext'
import type { ChaosTest } from '../types'
import { Badge, Empty, Panel } from '../components/ui'
import { MascotSays } from '../components/art/Mascot'
import { Confetti } from '../components/art/Effects'
import CustomDrill from '../components/CustomDrill'
import { GROUP_STYLE, SCENARIOS, scenarioOf, type Scenario, type ScenarioGroup } from '../utils/scenarios'
import { dateTimeOf } from '../utils/format'

const DECISION_EMOJI: Record<string, string> = { RESUME: '▶️', COMPLETE: '✅', RETRY: '🔁', VERIFY: '🔍', PAUSE: '✋', REROUTE: '↪️', WAIT: '⏳' }

export default function ScenarioLab() {
  const { live, isActive, refresh } = useLive()
  const toast = useToast()
  const [group, setGroup] = useState<ScenarioGroup | 'All'>('All')
  const [history, setHistory] = useState<ChaosTest[]>([])
  const [selected, setSelected] = useState<ChaosTest | null>(null)
  const [running, setRunning] = useState<string | null>(null)
  const [party, setParty] = useState(0)

  const loadHistory = useCallback(() => api.chaosHistory().then(setHistory).catch(() => {}), [])
  useEffect(() => { loadHistory() }, [loadHistory])

  const lastResult = useMemo(() => {
    const m = new Map<string, ChaosTest>()
    for (const h of history) if (h.mode === 'replay' && !m.has(h.chaos_type)) m.set(h.chaos_type, h)
    return m
  }, [history])

  const run = async (s: Scenario) => {
    setRunning(s.type)
    try {
      const t = await api.chaosReplay(s.type)
      setSelected(t)
      if (t.passed) setParty(Date.now())
      toast(`${s.title}: ${t.passed ? 'handled correctly' : 'check the report'}`, t.passed ? 'success' : 'warn')
      loadHistory()
      setTimeout(() => document.getElementById('comic')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
    } catch (e) { toast(errorMessage(e), 'error') } finally { setRunning(null) }
  }

  const runAll = async () => {
    setRunning('all')
    try {
      const r = await api.chaosReplayAll()
      toast(`${r.passed}/${r.total} real-world scenarios handled correctly`, r.passed === r.total ? 'success' : 'warn')
      if (r.passed === r.total) setParty(Date.now())
      loadHistory()
    } catch (e) { toast(errorMessage(e), 'error') } finally { setRunning(null) }
  }

  const injectLive = async (s: Scenario) => {
    if (!live) return
    try {
      const r = await api.chaosInjectLive(s.type, live.execution.id)
      toast(r.message, 'warn'); refresh(); loadHistory()
    } catch (e) { toast(errorMessage(e), 'error') }
  }

  const shown = SCENARIOS.filter(s => group === 'All' || s.group === group)
  const passed = SCENARIOS.filter(s => lastResult.get(s.type)?.passed).length

  return (
    <div className="space-y-5">
      {party > 0 && <Confetti key={party} pieces={50} />}

      <div className="flex flex-wrap items-end justify-between gap-4">
        <MascotSays mood={running ? 'thinking' : passed === SCENARIOS.length ? 'celebrate' : 'happy'} size={74}>
          <b className="font-display text-[19px] text-slate-100">🧪 Safety Drills</b><br />
          Real things that go wrong for real players. Pick one and I'll live through it on a separate practice village
          (your own village is never touched), then show you exactly what I saw and decided.
        </MascotSays>
        <div className="flex items-center gap-3">
          <div className="rounded-sm border border-ink-700 bg-ink-900 px-4 py-2 text-center shadow-paper">
            <div className="font-display text-[24px] font-bold text-emerald-300">{passed}/{SCENARIOS.length}</div>
            <div className="text-[11px] text-slate-500">handled correctly</div>
          </div>
          <button className="btn-primary !px-4 !py-2" onClick={runAll} disabled={running !== null}>
            <Zap size={15} /> {running === 'all' ? 'Running all…' : 'Run every scenario'}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {(['All', 'Connection', 'Device', 'Server', 'Game'] as const).map(g => (
          <button key={g} onClick={() => setGroup(g)}
            className={`rounded-full border px-3 py-1 text-[13px] font-medium transition ${group === g ? 'border-clay bg-indigo-900 text-indigo-300' : 'border-ink-600 bg-ink-900 text-slate-300 hover:bg-ink-800'}`}>
            {g === 'All' ? '🌍 All' : `${GROUP_STYLE[g].emoji} ${g}`}
          </button>
        ))}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {shown.map(s => {
          const last = lastResult.get(s.type)
          const st = GROUP_STYLE[s.group]
          return (
            <article key={s.type} className="panel card-lift flex flex-col overflow-hidden">
              <div className={`relative flex h-32 items-center justify-center ${st.bg}`}>
                <span className="float-slow text-[64px] drop-shadow-sm">{s.art}</span>
                <span className="absolute bottom-2 right-3 text-[28px]">{s.badge}</span>
                <span className={`absolute left-3 top-3 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${st.chip}`}>{s.group}</span>
                {last && <span className="absolute right-3 top-3">{last.passed ? <CheckCircle2 size={20} className="text-emerald-400" /> : <XCircle size={20} className="text-rose-400" />}</span>}
              </div>
              <div className="flex flex-1 flex-col p-4">
                <h3 className="font-display text-[16px] font-semibold leading-snug text-slate-100">{s.title}</h3>
                <p className="mt-1 flex-1 text-[12.5px] leading-relaxed text-slate-400">{s.story}</p>
                <div className="mt-2 text-[12px] text-slate-500">Expected: <Badge value={s.expect} /></div>
                <div className="mt-3 flex gap-2">
                  <button className="btn-primary flex-1" disabled={running !== null} onClick={() => run(s)}>
                    <PlayCircle size={14} /> {running === s.type ? 'Living it…' : 'Run scenario'}
                  </button>
                  <button className="btn-warn" disabled={!isActive} onClick={() => injectLive(s)} title={isActive ? 'Inject into the live run' : 'Start a run to inject live'}>Live</button>
                </div>
              </div>
            </article>
          )
        })}
      </div>

      <CustomDrill onResult={t => { setSelected(t); loadHistory(); setTimeout(() => document.getElementById('comic')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50) }} />

      <div id="comic">
        {selected ? <ComicStrip test={selected} /> : (
          <Panel title="Scenario output" icon={<span>🎞️</span>}><Empty>Run a scenario to see its comic-strip report here.</Empty></Panel>
        )}
      </div>

      <Panel title="Test history" icon={<span>🗂️</span>} bodyClass="p-0">
        {history.length === 0 ? <div className="p-4"><Empty>No tests yet</Empty></div> : (
          <div className="max-h-[360px] overflow-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="sticky top-0 bg-ink-900 text-[11px] uppercase tracking-wider text-slate-500">
                <tr className="border-b border-ink-700"><th className="px-4 py-2 font-medium">Scenario</th><th className="font-medium">Mode</th><th className="font-medium">Decision</th><th className="font-medium">Repeated</th><th className="pr-4 font-medium">Result</th></tr>
              </thead>
              <tbody>
                {history.map(h => {
                  const s = scenarioOf(h.chaos_type)
                  return (
                    <tr key={h.id} onClick={() => h.mode === 'replay' && setSelected(h)} className={`border-b border-ink-800 ${h.mode === 'replay' ? 'cursor-pointer hover:bg-ink-800' : ''}`}>
                      <td className="px-4 py-2 text-slate-200">{s?.art} {s?.title ?? h.chaos_type}<div className="text-[11px] text-slate-500">{dateTimeOf(h.created_at)}</div></td>
                      <td><Badge value={h.mode.toUpperCase()} tone={h.mode === 'live' ? 'orange' : 'violet'} dot={false} /></td>
                      <td>{h.report.recovery_decision ? <Badge value={h.report.recovery_decision} /> : '—'}</td>
                      <td>{h.mode === 'replay' ? (h.report.action_repeated ? <span className="text-rose-300">yes</span> : <span className="text-emerald-300">no</span>) : '—'}</td>
                      <td className="pr-4">{h.mode === 'replay' ? <Badge value={h.passed ? 'PASSED' : 'FAILED'} /> : <span className="text-[11px] text-slate-500">injected live</span>}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  )
}

function ComicStrip({ test }: { test: ChaosTest }) {
  const r = test.report
  const s = scenarioOf(r.failure_type)
  const main = r.reconciliation.find(e => e.decision === r.recovery_decision && e.trigger !== 'network_disconnect') ?? r.reconciliation[r.reconciliation.length - 1]
  const obs = (r.observed_state ?? {}) as Record<string, unknown>
  const saved = (r.last_saved_state ?? {}) as { step?: Record<string, unknown> | null }
  const panels = [
    { n: 1, title: 'What happened', art: s?.art ?? '💥', body: s?.story ?? r.description, tone: 'bg-sky-900' },
    { n: 2, title: 'What RaidOS saw', art: '🔎', tone: 'bg-amber-900',
      body: `Journal: step "${String(saved.step?.node ?? '—')}" was ${String(saved.step?.status ?? '—')}. Simulator: ${String(obs.display_state ?? '—').replace(/_/g, ' ').toLowerCase()}${obs.battle_id ? `, battle ${String(obs.battle_id)}` : ''}.` },
    { n: 3, title: 'What it decided', art: DECISION_EMOJI[r.recovery_decision] ?? '🧠', tone: 'bg-indigo-900',
      body: main ? main.reason : 'Normal branching handled it; no recovery needed.' },
    { n: 4, title: 'The result', art: test.passed ? '🏆' : '⚠️', tone: test.passed ? 'bg-emerald-900' : 'bg-rose-900',
      body: `${r.raids_completed} raids finished, ${r.deploy_count} deployments, ${r.action_repeated ? 'an action WAS repeated' : 'nothing repeated'}. Final status: ${r.final_status.toLowerCase()}.` },
  ]
  return (
    <Panel title={<span className="flex items-center gap-2">🎞️ {s?.title ?? r.failure_type} <Badge value={test.passed ? 'HANDLED CORRECTLY' : 'CHECK FAILED'} tone={test.passed ? 'green' : 'red'} /></span>}
      actions={<span className="font-mono text-[11px] text-slate-500">{r.execution_id}</span>}>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {panels.map((p, i) => (
          <div key={p.n} className="pop-in relative overflow-hidden rounded-sm border-2 border-ink-600 bg-ink-900" style={{ animationDelay: `${i * 160}ms` }}>
            <div className={`flex h-24 items-center justify-center ${p.tone}`}><span className="text-[46px]">{p.art}</span></div>
            <span className="absolute left-2 top-2 grid h-6 w-6 place-items-center rounded-full border-2 border-ink-600 bg-ink-900 font-display text-[12px] font-bold text-slate-100">{p.n}</span>
            <div className="border-t-2 border-ink-600 p-3">
              <div className="font-display text-[14px] font-semibold text-slate-100">{p.title}</div>
              <p className="mt-1 text-[12.5px] leading-snug text-slate-300">{p.body}</p>
            </div>
          </div>
        ))}
      </div>
      {s && <p className="mt-3 rounded-lg bg-ink-800 px-3 py-2 text-[13px] text-slate-200"><b>Takeaway:</b> {s.lesson}</p>}
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-slate-500">
        {Object.entries(r.checks).map(([k, v]) => (
          <span key={k} className="flex items-center gap-1">{v ? <CheckCircle2 size={13} className="text-emerald-400" /> : <XCircle size={13} className="text-rose-400" />}{k.replace(/_/g, ' ')}</span>
        ))}
      </div>
    </Panel>
  )
}
