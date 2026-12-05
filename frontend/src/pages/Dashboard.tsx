// Home: laid out like the reference presentation's three slides, then the live dashboard.
//   slide 1  castle + knight + big title          -> what RaidOS is, Quick start
//   slide 2  dragon + framed text box             -> what RaidOS is doing right now
//   slide 3  "Done today" red-arrow list + goblin -> today's results
import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Play } from 'lucide-react'
import { api, errorMessage } from '../services/api'
import { useLive } from '../context/LiveContext'
import { useToast } from '../context/ToastContext'
import type { Analytics, DashboardStats, ExecutionSummary, Schedule, SystemHealth, Workflow } from '../types'
import { Badge, CountUp, Empty, Panel, Progress } from '../components/ui'
import GameScreen from '../components/GameScreen'
import { HudFrame } from '../components/art/Hud'
import { narrate } from '../components/art/Narrator'
import { PixelGoblin, PixelKnight } from '../components/art/PixelArt'
import { Dragon, dragonPose } from '../components/art/Dragon'
import { FrameDraw, Typewriter } from '../components/art/Motion'
import { compactNumber, dateTimeOf, percent, timeOf } from '../utils/format'

function Castle() {
  return (
    <svg viewBox="0 0 1100 300" preserveAspectRatio="xMinYMax slice" className="absolute inset-0 h-full w-full" aria-hidden>
      <defs>
        <linearGradient id="dusk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#5A0F0A" /><stop offset=".6" stopColor="#2A0706" /><stop offset="1" stopColor="#120404" /></linearGradient>
      </defs>
      <rect width="1100" height="300" fill="url(#dusk)" />
      <g transform="translate(420 40)">
      <g fill="#140404" stroke="#3A0B08" strokeWidth="1">
        <path d="M20 260V120h18V96l14-20 14 20v24h20V140h40V60h12V36l16-24 16 24v24h12v80h30V100h14V80l12-16 12 16v20h14v160z" />
        <path d="M240 260V150h24v-22h12v22h20v-40h14V92l10-14 10 14v18h14v150z" />
      </g>
      {[[46, 150], [52, 180], [150, 100], [158, 130], [250, 170], [302, 150], [320, 190]].map(([x, y], i) => (
        <rect key={i} x={x} y={y} width="6" height="9" fill="#FF6A1F" className="twinkle" style={{ animationDelay: `${i * .4}s` }} />
      ))}
      </g>
    </svg>
  )
}

/** Slide frame: menu row + content + footer counter, as in each reference slide. */
function Slide({ n, title, children, active }: { n: number; title: string; children: React.ReactNode; active: number }) {
  const delay = (n - 1) * 0.35
  const items = ['Overview', 'Right now', 'Done today', 'Village', 'Reports']
  return (
    <section className="slide-in relative overflow-hidden border border-ink-600 bg-black/40" style={{ animationDelay: `${delay}s` }}>
      <FrameDraw delay={delay + 0.3} />
      <div className="relative z-10 flex items-center gap-4 border-b border-ink-700/70 px-4 py-2">
        <span className="font-pixel text-[14px] text-slate-100">≡</span>
        {items.map((m, i) => <span key={m} className={`font-pixel text-[10.5px] uppercase tracking-wider ${i === active ? 'text-slate-100' : 'text-slate-600'}`}>{m}</span>)}
        <span className="ml-auto hidden items-center gap-3 md:flex"><span className="h-px w-16 bg-ink-600" /><span className="font-pixel text-[10.5px] uppercase text-slate-100">{title}</span></span>
      </div>
      {children}
      <div className="relative z-10 flex items-center gap-4 px-4 pb-2 pt-1">
        <span className="font-pixel text-[10.5px] uppercase tracking-wider text-[#E8301F]">RaidOS</span>
        <span className="h-px flex-1 bg-ink-600" />
        <span className="font-pixel text-[10.5px] text-slate-400">{String(n).padStart(2, '0')}/03</span>
      </div>
    </section>
  )
}

export default function Dashboard() {
  const [stats, setStats] = useState<DashboardStats | null>(null)
  const [recent, setRecent] = useState<ExecutionSummary[]>([])
  const [workflows, setWorkflows] = useState<Workflow[]>([])
  const [schedules, setSchedules] = useState<Schedule[]>([])
  const [health, setHealth] = useState<SystemHealth | null>(null)
  const [an, setAn] = useState<Analytics | null>(null)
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
    api.analytics().then(setAn).catch(() => {})
  }, [])
  useEffect(() => { load(); const t = setInterval(load, 4000); return () => clearInterval(t) }, [load])

  const sample = workflows.find(w => w.is_sample) ?? workflows[0]
  const quickStart = async () => {
    if (!sample) return
    try { const r = await api.start(sample.id, true); toast(r.message); await refresh(); navigate('/monitor') }
    catch (e) { toast(errorMessage(e), 'error') }
  }

  const ex = live?.execution
  const story = narrate(isActive ? live : (ex?.status === 'COMPLETED' ? live : null))
  const today = new Date().toDateString()
  const todayRuns = recent.filter(r => r.started_at && new Date(r.started_at).toDateString() === today)
  const raidsToday = todayRuns.reduce((a, r) => a + r.raids_completed, 0)
  const rescuesToday = todayRuns.reduce((a, r) => a + r.recovery_count, 0)
  const upcoming = schedules.filter(s => s.enabled && s.next_run_at)

  return (
    <div className="space-y-5">
      {error && <div className="border border-rose-400 bg-rose-900 px-4 py-3 text-rose-300">{error}</div>}

      {/* ---------- slide 1: castle + knight ---------- */}
      <Slide n={1} title="RaidOS" active={0}>
        <div className="relative min-h-[300px]">
          <Castle />
          <div className="relative z-10 grid gap-4 p-6 md:grid-cols-[1fr_auto]">
            <div className="flex flex-col justify-end">
              <p className="font-pixel text-[11px] uppercase tracking-wider text-slate-300">Reliable gaming automation with intelligent crash recovery</p>
              <h1 className="flicker mt-3 font-brush text-[72px] font-normal leading-none tracking-tight text-slate-100 [text-shadow:4px_4px_0_#000]">RAIDOS</h1>
              <p className="mt-4 max-w-xl font-pixel text-[11px] uppercase leading-relaxed text-slate-300">
                <Typewriter delay={700} speed={14} text="Build your own raid workflow, watch it play live, and survive crashes, freezes and lost Wi-Fi. After any failure RaidOS checks what really happened in the game, and never repeats a verified action." />
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                <button className="btn-primary" onClick={quickStart} disabled={isActive || !sample}><Play size={14} /> {isActive ? 'Raid in progress' : 'Start 10 raids'}</button>
                <Link to="/builder" className="btn-ghost">Build a workflow</Link>
                <Link to="/companion" className="btn-ghost">Play a real game</Link>
              </div>
            </div>
            <div className="relative hidden self-end md:block">
              <div className="border border-ink-500 bg-black/30 px-6 pb-2 pt-6 [clip-path:polygon(8%_0,100%_0,92%_100%,0_100%)]">
                <div className="raidy-bob"><PixelKnight px={8} /></div>
              </div>
            </div>
          </div>
        </div>
      </Slide>

      {/* ---------- slide 2: dragon + framed text box ---------- */}
      <Slide n={2} title="Right now" active={1}>
        <div className="grid items-center gap-4 p-6 md:grid-cols-[auto_1fr]">
          <div className="hidden md:block"><div className="float-slow"><Dragon pose={dragonPose(live, isActive)} height={230} /></div></div>
          <div className="relative">
            <h2 className="mb-3 inline-block font-brush text-[26px] font-normal text-slate-100">Right now</h2>
            <div className="panel p-5">
              <p className="font-pixel text-[11px] uppercase leading-relaxed text-slate-200"><Typewriter key={story.text} text={story.text} delay={0} speed={9} keepCursor /></p>
              {ex && (
                <div className="mt-4 space-y-2">
                  <div className="flex flex-wrap items-center gap-2 text-[14px]">
                    <span className="font-semibold text-slate-100">{ex.workflow_name}</span><Badge value={`v${ex.version_number}`} tone="violet" dot={false} raw /><Badge value={ex.status} />
                    <span className="ml-auto font-pixel text-[11px] text-slate-400">{ex.raids_completed}/{ex.total_raids} raids · {ex.recovery_count} rescues</span>
                  </div>
                  <Progress value={percent(ex.raids_completed, ex.total_raids)} tone="bg-[#E8301F]" />
                  {isActive && <Link to="/monitor" className="btn-ghost mt-1">Open the arena →</Link>}
                </div>
              )}
            </div>
          </div>
        </div>
      </Slide>

      {/* ---------- slide 3: done today + goblin ---------- */}
      <Slide n={3} title="Done today" active={2}>
        <div className="grid items-end gap-4 p-6 md:grid-cols-[1fr_auto]">
          <div>
            <h2 className="font-brush text-[34px] font-normal leading-snug text-slate-100 [text-shadow:3px_3px_0_#000]"><Typewriter text="Done today" delay={1300} speed={70} /></h2>
            <p className="mt-3 font-pixel text-[12px] uppercase leading-relaxed text-slate-200">
              {raidsToday} raids finished, {rescuesToday} problems fixed on their own,<br />and not a single action done twice
            </p>
            <ul className="arrow-list mt-4 space-y-2 font-pixel text-[11px] uppercase leading-relaxed text-slate-300">
              <li>Recovery score {an?.recovery_score ?? 100}/100: {an?.recoveries_automatic ?? 0} recoveries handled automatically, {an?.recoveries_manual ?? 0} needed a person</li>
              <li>{an?.duplicates_prevented ?? 0} duplicate actions prevented · average recovery {an?.avg_recovery_seconds ?? 0}s</li>
              <li>{health?.overall === 'ok' ? 'Shield: every part of RaidOS is protected' : 'Shield: a failsafe needs your attention'}{upcoming.length ? ` · next Autopilot session ${timeOf(upcoming[0].next_run_at)}` : ''}</li>
            </ul>
          </div>
          <div className="hidden md:block"><div className="raidy-bob"><PixelGoblin px={8} /></div></div>
        </div>
      </Slide>

      {/* ---------- live dashboard ---------- */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {[
          ['Raids done', stats?.total_raids ?? 0, `${stats?.total_executions ?? 0} runs`],
          ['Victories', stats?.successful_raids ?? 0, `${stats?.failed_raids ?? 0} lost`],
          ['Self-rescues', stats?.recovery_count ?? 0, 'fixed without you'],
          ['Recovery score', an?.recovery_score ?? 100, 'out of 100'],
          ['Duplicates', an?.duplicate_actions ?? 0, `${an?.duplicates_prevented ?? 0} prevented`],
          ['Drills passed', stats ? `${stats.chaos_tests_passed}/${stats.chaos_tests_total}` : '—', 'failure drills'],
        ].map(([l, v, h]) => (
          <div key={String(l)} className="panel card-lift px-4 py-3">
            <div className="label">{l}</div>
            <div className="mt-1 font-display text-[28px] font-extrabold text-slate-100">{typeof v === 'number' ? <CountUp value={v} /> : v}</div>
            <div className="mt-1 text-[12.5px] text-slate-500">{h}</div>
          </div>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-5">
        <Panel title="Recent runs" className="xl:col-span-3" bodyClass="p-0" actions={<Link to="/history" className="btn-ghost !py-1">Reports</Link>}>
          {recent.length === 0 ? <div className="p-4"><Empty>No runs yet. Press Start 10 raids above.</Empty></div> : (
            <table className="w-full text-left text-[14px]">
              <thead className="font-pixel text-[10.5px] uppercase tracking-wider text-slate-500">
                <tr className="border-b border-ink-700"><th className="px-4 py-2">Workflow</th><th>Raids</th><th>Rescues</th><th>Started</th><th className="pr-4">Status</th></tr>
              </thead>
              <tbody>
                {recent.map(r => (
                  <tr key={r.id} className="cursor-pointer border-b border-ink-800 last:border-0 hover:bg-ink-800" onClick={() => navigate(`/history?run=${r.id}`)}>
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
        <div className="space-y-3 xl:col-span-2">
          <HudFrame label="VILLAGE CAM" right={isActive ? "LIVE" : "IDLE"}>{stats && <GameScreen sim={live?.simulator ?? stats.simulator} />}</HudFrame>
          <div className="grid grid-cols-4 gap-2 font-pixel text-[11px] uppercase">
            {stats && ([['Gold', stats.simulator.resources.gold], ['Elixir', stats.simulator.resources.elixir], ['Dark', stats.simulator.resources.dark_elixir], ['Gems', stats.simulator.resources.gems]] as const).map(([k, v]) => (
              <div key={k} className="border border-ink-700 bg-black/40 px-2 py-1.5 text-center"><div className="text-slate-500">{k}</div><div className="text-slate-100">{compactNumber(v)}</div></div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
