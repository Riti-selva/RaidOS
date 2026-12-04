// Command Center (home): hero, live run with Raidy narrating, stats, guided demo,
// live architecture, recent runs and the game-adapter roadmap.
import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Network, Play, Plug, Sparkles } from 'lucide-react'
import { api, errorMessage } from '../services/api'
import { useLive } from '../context/LiveContext'
import { useToast } from '../context/ToastContext'
import type { AdapterInfo, DashboardStats, ExecutionSummary, Workflow } from '../types'
import { Badge, CountUp, Empty, Panel, Progress } from '../components/ui'
import ArchitectureDiagram from '../components/ArchitectureDiagram'
import DemoChecklist from '../components/DemoChecklist'
import GameScreen from '../components/GameScreen'
import HeroScene from '../components/art/HeroScene'
import Narrator from '../components/art/Narrator'
import { dateTimeOf, percent } from '../utils/format'

function Stat({ emoji, label, value, hint, tone = 'text-slate-100' }: { emoji: string; label: string; value: React.ReactNode; hint?: string; tone?: string }) {
  return (
    <div className="panel card-lift hover-wiggle flex items-center gap-3 px-4 py-3.5">
      <span className="wiggle-target grid h-14 w-14 shrink-0 place-items-center rounded-2xl border-2 border-b-4 border-ink-700 bg-ink-800 text-[28px]">{emoji}</span>
      <div className="min-w-0">
        <div className="label">{label}</div>
        <div className={`font-display text-[28px] leading-tight tabular-nums ${tone}`}>{typeof value === 'number' ? <CountUp value={value} /> : value}</div>
        {hint && <div className="truncate text-[11.5px] text-slate-500">{hint}</div>}
      </div>
    </div>
  )
}

export default function Dashboard() {
  const [stats, setStats] = useState<DashboardStats | null>(null)
  const [recent, setRecent] = useState<ExecutionSummary[]>([])
  const [workflows, setWorkflows] = useState<Workflow[]>([])
  const [adapters, setAdapters] = useState<AdapterInfo[]>([])
  const [error, setError] = useState('')
  const { live, isActive, refresh, backendOnline, socket } = useLive()
  const toast = useToast()
  const navigate = useNavigate()

  const load = useCallback(async () => {
    try {
      const [s, r, w] = await Promise.all([api.stats(), api.recent(), api.workflows()])
      setStats(s); setRecent(r); setWorkflows(w); setError('')
    } catch (e) { setError(errorMessage(e)) }
  }, [])
  useEffect(() => { load(); const t = setInterval(load, 3000); return () => clearInterval(t) }, [load])
  useEffect(() => { api.adapters().then(setAdapters).catch(() => {}) }, [])

  const sample = workflows.find(w => w.is_sample) ?? workflows[0]
  const quickStart = async () => {
    if (!sample) return
    try {
      const r = await api.start(sample.id, true)
      toast(r.message); await refresh(); navigate('/monitor')
    } catch (e) { toast(errorMessage(e), 'error') }
  }

  const ex = live?.execution
  const minutesSaved = (stats?.total_raids ?? 0) * 4
  return (
    <div className="space-y-5">
      {/* ---------- hero ---------- */}
      <section className="relative h-[270px] overflow-hidden rounded-2xl border border-ink-700 shadow-paper">
        <HeroScene />
        <div className="relative flex h-full flex-col justify-center gap-3 px-8">
          <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-clay/40 bg-ink-900/90 px-3 py-1 text-[12px] font-semibold text-indigo-300">
            <Sparkles size={13} /> Verified-state automation · simulator prototype
          </span>
          <h1 className="max-w-xl font-display text-[38px] font-bold leading-[1.05] text-slate-100">
            Raids that <span className="text-clay">heal themselves</span>.
          </h1>
          <p className="max-w-lg text-[14.5px] leading-relaxed text-slate-300">
            Wi-Fi drops, crashes, lag, maintenance, expired bases: RaidOS writes every move down, proves it happened,
            and picks the safe next move. Nothing is ever done twice.
          </p>
          <div className="flex flex-wrap gap-2">
            <button className="btn-primary !px-4 !py-2 !text-[14px]" onClick={quickStart} disabled={isActive || !sample}>
              <Play size={16} /> {isActive ? 'A run is in progress' : 'Quick Start · 10 raids'}
            </button>
            <Link to="/scenarios" className="btn-ghost !px-4 !py-2 !text-[14px]">🧪 Try a real-world failure</Link>
            <Link to="/autopilot" className="btn-ghost !px-4 !py-2 !text-[14px]">🤖 Autopilot</Link>
          </div>
        </div>
      </section>

      {error && <div className="rounded-lg border border-rose-400/40 bg-rose-900 px-4 py-3 text-sm text-rose-300">{error}</div>}

      {/* ---------- stats ---------- */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat emoji="⚔️" label="Raids done" value={stats?.total_raids ?? '—'} hint={`${stats?.total_executions ?? 0} runs`} />
        <Stat emoji="🏆" label="Victories" value={stats?.successful_raids ?? '—'} tone="text-emerald-300" hint={`${stats?.failed_raids ?? 0} lost`} />
        <Stat emoji="🛟" label="Self-recoveries" value={stats?.recovery_count ?? '—'} tone="text-amber-300" hint="handled without a person" />
        <Stat emoji="🧪" label="Scenarios passed" value={stats ? `${stats.chaos_tests_passed}/${stats.chaos_tests_total}` : '—'} tone="text-violet-300" hint="real-world failure tests" />
        <Stat emoji="⏱️" label="Time saved" value={`${minutesSaved}m`} hint="≈ 4 min per raid by hand" />
        <Stat emoji="🧩" label="Workflows" value={stats?.total_workflows ?? '—'} hint="versioned & pinned" />
      </div>

      {/* ---------- current run ---------- */}
      <div className="grid gap-4 xl:grid-cols-5">
        <Panel title="Right now" icon={<span>🎙️</span>} className="xl:col-span-3"
          actions={ex && <Link to="/monitor" className="btn-ghost">Open Live Arena →</Link>}>
          <Narrator live={isActive ? live : (ex?.status === 'COMPLETED' ? live : null)} size={78} />
          {ex && (
            <div className="mt-3 rounded-xl border border-ink-700 bg-ink-950 p-3">
              <div className="flex flex-wrap items-center gap-2 text-[13px]">
                <span className="font-semibold text-slate-100">{ex.workflow_name}</span>
                <Badge value={`v${ex.version_number}`} tone="violet" dot={false} raw />
                <Badge value={ex.status} />
                <span className="ml-auto font-mono text-[12px] text-slate-400">{ex.raids_completed}/{ex.total_raids} raids · {ex.recovery_count} recoveries</span>
              </div>
              <div className="mt-2"><Progress value={percent(ex.raids_completed, ex.total_raids)} tone="bg-clay" /></div>
            </div>
          )}
        </Panel>
        <div className="xl:col-span-2">
          <div className="overflow-hidden rounded-2xl border border-ink-700 bg-[#1B2547] p-1.5 shadow-paper">
            {stats && <GameScreen sim={live?.simulator ?? stats.simulator} />}
          </div>
        </div>
      </div>

      <DemoChecklist live={live} stats={stats} />

      <Panel title="System architecture" icon={<Network size={15} />} bodyClass="p-3"
        actions={<span className="text-[11px] text-slate-500">live · red line = link down · outlined = busy · click a box</span>}>
        <ArchitectureDiagram backendOnline={backendOnline} socketOpen={socket === 'open'}
          simUp={(live?.simulator ?? stats?.simulator)?.network_up ?? true} status={isActive ? live?.execution.status : undefined} />
      </Panel>

      <div className="grid gap-4 xl:grid-cols-3">
        <Panel title="Recent runs" icon={<span>📜</span>} className="xl:col-span-2" bodyClass="p-0"
          actions={<Link to="/history" className="btn-ghost">All reports</Link>}>
          {recent.length === 0 ? <div className="p-4"><Empty>No runs yet. Press Quick Start above.</Empty></div> : (
            <table className="w-full text-left text-[13px]">
              <thead className="text-[11px] uppercase tracking-wider text-slate-500">
                <tr className="border-b border-ink-700"><th className="px-4 py-2 font-medium">Run</th><th className="font-medium">Workflow</th><th className="font-medium">Raids</th><th className="font-medium">Recoveries</th><th className="font-medium">Started</th><th className="pr-4 font-medium">Status</th></tr>
              </thead>
              <tbody>
                {recent.map(r => (
                  <tr key={r.id} className="cursor-pointer border-b border-ink-800 last:border-0 hover:bg-ink-800" onClick={() => navigate(`/history?run=${r.id}`)}>
                    <td className="px-4 py-2 font-mono text-[12px] text-slate-400">{r.id}</td>
                    <td className="text-slate-200">{r.workflow_name} <span className="text-slate-500">v{r.version_number}</span></td>
                    <td className="tabular-nums">{r.raids_completed}/{r.total_raids}</td>
                    <td className="tabular-nums">{r.recovery_count}</td>
                    <td className="text-slate-500">{dateTimeOf(r.started_at)}</td>
                    <td className="pr-4"><Badge value={r.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>

        <Panel title="Plug in a real game" icon={<Plug size={15} />}>
          <p className="text-[12.5px] leading-relaxed text-slate-400">
            The engine only needs five calls from a game: <b className="text-slate-200">observe, perform, find evidence, session status, time</b>.
            Swap the adapter and the journal, recovery, Plan B and Autopilot all keep working.
          </p>
          <ul className="mt-3 space-y-2">
            {adapters.map(a => (
              <li key={a.key} className="flex items-start gap-2.5 rounded-lg border border-ink-700 bg-ink-950 p-2.5">
                <span className="text-[20px]">{a.key === 'simulator' ? '🎮' : '👁️'}</span>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-[13px] font-semibold text-slate-100">{a.name}
                    <Badge value={a.status.toUpperCase()} tone={a.status === 'active' ? 'green' : 'orange'} dot={false} />
                  </div>
                  <p className="text-[11.5px] leading-snug text-slate-500">{a.detail}</p>
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] text-slate-500">Only for games whose terms allow automation. Never Clash of Clans.</p>
        </Panel>
      </div>
    </div>
  )
}
