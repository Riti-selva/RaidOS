// Home: greeting + quick actions, stats, the live run with Raidy narrating,
// Shield summary, upcoming Autopilot sessions, latest alerts and recent runs.
import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Play } from 'lucide-react'
import { api, errorMessage } from '../services/api'
import { useLive } from '../context/LiveContext'
import { useToast } from '../context/ToastContext'
import type { DashboardStats, ExecutionSummary, Schedule, SystemHealth, Workflow } from '../types'
import { Badge, CountUp, Empty, Panel, Progress } from '../components/ui'
import GameScreen from '../components/GameScreen'
import HeroScene from '../components/art/HeroScene'
import Narrator from '../components/art/Narrator'
import { dateTimeOf, percent, timeOf } from '../utils/format'

function Stat({ emoji, label, value, hint, tone = 'text-slate-100' }: { emoji: string; label: string; value: React.ReactNode; hint?: string; tone?: string }) {
  return (
    <div className="panel card-lift hover-wiggle flex items-center gap-3 px-4 py-3.5">
      <span className="wiggle-target grid h-14 w-14 shrink-0 place-items-center rounded-2xl border-2 border-b-4 border-ink-700 bg-ink-800 text-[28px]">{emoji}</span>
      <div className="min-w-0">
        <div className="label">{label}</div>
        <div className={`font-display text-[28px] leading-tight tabular-nums ${tone}`}>{typeof value === 'number' ? <CountUp value={value} /> : value}</div>
        {hint && <div className="truncate text-[11.5px] font-semibold text-slate-500">{hint}</div>}
      </div>
    </div>
  )
}

function greeting() {
  const h = new Date().getHours()
  return h < 5 ? 'Late-night raiding' : h < 12 ? 'Good morning, chief' : h < 18 ? 'Good afternoon, chief' : 'Good evening, chief'
}

export default function Dashboard() {
  const [stats, setStats] = useState<DashboardStats | null>(null)
  const [recent, setRecent] = useState<ExecutionSummary[]>([])
  const [workflows, setWorkflows] = useState<Workflow[]>([])
  const [schedules, setSchedules] = useState<Schedule[]>([])
  const [health, setHealth] = useState<SystemHealth | null>(null)
  const [error, setError] = useState('')
  const { live, isActive, refresh } = useLive()
  const toast = useToast()
  const navigate = useNavigate()

  const load = useCallback(async () => {
    try {
      const [s, r, w] = await Promise.all([api.stats(), api.recent(), api.workflows()])
      setStats(s); setRecent(r); setWorkflows(w); setError('')
    } catch (e) { setError(errorMessage(e)) }
    api.schedules().then(setSchedules).catch(() => {})
    api.health().then(setHealth).catch(() => setHealth(null))
  }, [])
  useEffect(() => { load(); const t = setInterval(load, 3500); return () => clearInterval(t) }, [load])

  const sample = workflows.find(w => w.is_sample) ?? workflows[0]
  const quickStart = async () => {
    if (!sample) return
    try {
      const r = await api.start(sample.id, true)
      toast(r.message); await refresh(); navigate('/monitor')
    } catch (e) { toast(errorMessage(e), 'error') }
  }

  const ex = live?.execution
  const upcoming = schedules.filter(s => s.enabled && s.next_run_at).slice(0, 3)
  const alerts = (live?.recovery_events ?? []).slice(0, 4)
  const shieldOk = health?.overall === 'ok'
  return (
    <div className="space-y-5">
      {/* ---------- hero ---------- */}
      <section className="relative h-[260px] overflow-hidden rounded-[26px] border-4 border-white shadow-note">
        <HeroScene />
        <div className="relative flex h-full flex-col justify-center gap-3 px-8">
          <span className="inline-flex w-fit items-center gap-1.5 rounded-full border-2 border-white bg-white/90 px-3 py-1 text-[12px] font-black uppercase text-indigo-300">👋 {greeting()}</span>
          <h1 className="max-w-xl font-display text-[44px] leading-[1.02] tracking-wide text-white [text-shadow:0_4px_0_#1B2547,0_0_24px_rgba(27,37,71,.35)]">
            Raids that <span className="text-[#FFC21A]">heal themselves</span>.
          </h1>
          <p className="max-w-lg rounded-xl bg-white/85 px-3 py-1.5 text-[14px] font-bold leading-snug text-slate-300 backdrop-blur">
            Wi-Fi drops, crashes, lag, maintenance, expired bases: RaidOS writes every move down, proves it happened,
            and picks the safe next move. Nothing is ever done twice.
          </p>
          <div className="flex flex-wrap gap-2">
            <button className="btn-primary !px-5 !py-2 !text-[15px]" onClick={quickStart} disabled={isActive || !sample}>
              <Play size={17} /> {isActive ? 'Raid in progress' : 'Start 10 raids'}
            </button>
            <Link to="/companion" className="btn-ghost !px-4 !py-2 !text-[15px]">📱 Play a real game</Link>
            <Link to="/autopilot" className="btn-ghost !px-4 !py-2 !text-[15px]">🤖 Schedule</Link>
          </div>
        </div>
      </section>

      {error && <div className="rounded-2xl border-2 border-rose-400 bg-rose-900 px-4 py-3 font-bold text-rose-300">{error}</div>}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat emoji="⚔️" label="Raids done" value={stats?.total_raids ?? 0} hint={`${stats?.total_executions ?? 0} runs`} />
        <Stat emoji="🏆" label="Victories" value={stats?.successful_raids ?? 0} tone="text-emerald-300" hint={`${stats?.failed_raids ?? 0} lost`} />
        <Stat emoji="🛟" label="Self-rescues" value={stats?.recovery_count ?? 0} tone="text-amber-300" hint="fixed without you" />
        <Stat emoji="🛡️" label="Repeated actions" value={0} tone="text-emerald-300" hint="never done twice" />
        <Stat emoji="⏱️" label="Time saved" value={`${(stats?.total_raids ?? 0) * 4}m`} hint="≈ 4 min per raid" />
        <Stat emoji="🧪" label="Drills passed" value={stats ? `${stats.chaos_tests_passed}/${stats.chaos_tests_total}` : '—'} tone="text-violet-300" hint="safety drills" />
      </div>

      <div className="grid gap-4 xl:grid-cols-5">
        <Panel title="🎙️ Right now" className="xl:col-span-3"
          actions={ex && <Link to="/monitor" className="btn-ghost !py-1">Open Live Arena →</Link>}>
          <Narrator live={isActive ? live : (ex?.status === 'COMPLETED' ? live : null)} size={78} />
          {ex && (
            <div className="mt-3 rounded-2xl border-2 border-ink-700 bg-ink-850 p-3">
              <div className="flex flex-wrap items-center gap-2 text-[13px]">
                <span className="font-display text-[16px] text-slate-100">{ex.workflow_name}</span>
                <Badge value={ex.status} />
                <span className="ml-auto font-mono text-[12px] text-slate-400">{ex.raids_completed}/{ex.total_raids} raids · {ex.recovery_count} rescues</span>
              </div>
              <div className="mt-2"><Progress value={percent(ex.raids_completed, ex.total_raids)} tone="bg-[#FF8A1F]" /></div>
            </div>
          )}
        </Panel>
        <div className="xl:col-span-2">
          <div className="overflow-hidden rounded-[22px] border-4 border-navy bg-navy p-1 shadow-note">
            {stats && <GameScreen sim={live?.simulator ?? stats.simulator} />}
          </div>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Panel title="🛡️ Shield" actions={<Link to="/shield" className="btn-ghost !py-1">Details</Link>}>
          {!health ? <Empty>Checking every part of RaidOS…</Empty> : (
            <>
              <div className={`flex items-center gap-3 rounded-2xl border-2 p-3 ${shieldOk ? 'border-emerald-400 bg-emerald-900' : 'border-amber-400 bg-amber-900'}`}>
                <span className="text-[34px]">{shieldOk ? '🛡️' : '⚠️'}</span>
                <div>
                  <div className="font-display text-[18px] text-slate-100">{shieldOk ? 'Fully protected' : health.overall === 'down' ? 'A failsafe is active' : 'Needs attention'}</div>
                  <div className="text-[12px] font-bold text-slate-400">Every part has a backup plan if it fails.</div>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {health.components.map(c => (
                  <span key={c.key} title={`${c.name}: ${c.detail}`} className={`flex items-center gap-1 rounded-full border-2 px-2 py-0.5 text-[12px] font-bold ${c.status === 'ok' ? 'border-emerald-400/60 bg-emerald-900 text-emerald-300' : c.status === 'degraded' ? 'border-amber-400 bg-amber-900 text-amber-300' : 'border-rose-400 bg-rose-900 text-rose-300'}`}>
                    {c.emoji} {c.name}
                  </span>
                ))}
              </div>
            </>
          )}
        </Panel>

        <Panel title="🤖 Up next" actions={<Link to="/autopilot" className="btn-ghost !py-1">Autopilot</Link>}>
          {upcoming.length === 0 ? <Empty>No sessions scheduled. Let Autopilot raid for you while you're away.</Empty> : (
            <ul className="space-y-2">
              {upcoming.map(s => (
                <li key={s.id} className="flex items-center gap-3 rounded-2xl border-2 border-ink-700 bg-ink-850 px-3 py-2">
                  <span className="text-[22px]">🗓️</span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-extrabold text-slate-200">{s.name}</div>
                    <div className="text-[12px] font-semibold text-slate-500">{s.workflow_name} · {s.sessions_done}/{s.sessions_total} sessions</div>
                  </div>
                  <span className="rounded-full bg-sky-900 px-2 py-0.5 font-mono text-[11.5px] text-sky-300">{timeOf(s.next_run_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="🔔 Latest rescues" actions={<Link to="/sessions" className="btn-ghost !py-1">Recovery</Link>}>
          {alerts.length === 0 ? <Empty>Nothing went wrong in the current run. 🎉</Empty> : (
            <ul className="space-y-2">
              {alerts.map(a => (
                <li key={a.id} className="rounded-2xl border-2 border-ink-700 bg-ink-850 px-3 py-2">
                  <div className="flex items-center gap-2"><Badge value={a.decision} /><span className="font-mono text-[11px] text-slate-500">{timeOf(a.created_at)}</span></div>
                  <p className="mt-1 line-clamp-2 text-[12.5px] font-semibold leading-snug text-slate-300">{a.reason}</p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <Panel title="📜 Recent runs" bodyClass="p-0" actions={<Link to="/history" className="btn-ghost !py-1">All reports</Link>}>
        {recent.length === 0 ? <div className="p-4"><Empty>No runs yet. Press Start 10 raids above.</Empty></div> : (
          <table className="w-full text-left text-[13px]">
            <thead className="text-[11px] font-black uppercase tracking-wider text-slate-500">
              <tr className="border-b-2 border-ink-800"><th className="px-4 py-2">Workflow</th><th>Raids</th><th>Rescues</th><th>Started</th><th className="pr-4">Status</th></tr>
            </thead>
            <tbody>
              {recent.map(r => (
                <tr key={r.id} className="cursor-pointer border-b-2 border-ink-800 font-semibold last:border-0 hover:bg-ink-800" onClick={() => navigate(`/history?run=${r.id}`)}>
                  <td className="px-4 py-2 text-slate-200">{r.workflow_name} <span className="text-slate-500">v{r.version_number}</span></td>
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
    </div>
  )
}
