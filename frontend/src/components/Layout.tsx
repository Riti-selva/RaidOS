// App shell in the "crimson pixel presentation" style:
//   big two-line pixel title  ->  framed screen (menu bar, page, NAME ──── 03/10 footer)
//   ->  bottom strip (tagline left, run controls right).
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Bell, OctagonX, PauseCircle, Play, PlayCircle, Settings as Gear, Square, Volume2, VolumeX, Zap } from 'lucide-react'
import { useLive } from '../context/LiveContext'
import { usePrefs } from '../context/PrefsContext'
import { useToast } from '../context/ToastContext'
import { api, errorMessage } from '../services/api'
import { Badge } from './ui'
import Mascot from './art/Mascot'
import { CelebrationLayer } from './art/Effects'
import SkyWorld from './art/SkyWorld'
import VictoryBanner from './art/VictoryBanner'
import { PixelSquares } from './art/PixelArt'
import { inkTitleStyle } from './art/Hud'
import BootGate from './BootGate'
import { FrameDraw, Typewriter } from './art/Motion'
import { sfx } from '../utils/sfx'
import { timeOf } from '../utils/format'

export const NAV = [
  { to: '/', label: 'Home', end: true },
  { to: '/monitor', label: 'Arena', live: true },
  { to: '/builder', label: 'Workflows' },
  { to: '/companion', label: 'Real game' },
  { to: '/autopilot', label: 'Autopilot' },
  { to: '/sessions', label: 'Recovery' },
  { to: '/scenarios', label: 'Drills' },
  { to: '/shield', label: 'Shield' },
  { to: '/history', label: 'Reports' },
  { to: '/settings', label: 'Settings' },
]

const DRILLS = [
  ['network_disconnect', 'Wi-Fi drops'],
  ['game_crash', 'Game app crashes after a tap'],
  ['game_freeze', 'Game app freezes'],
  ['backend_restart', 'Backend crash after a tap'],
  ['delayed_response', 'Lag spike'],
  ['server_maintenance', 'Server maintenance'],
  ['deploy_rejected', 'Base expires (Plan B)'],
  ['unexpected_popup', 'Offer pop-up'],
  ['dry_spell', 'Dry spell'],
  ['unknown_state', 'Unknown state'],
] as const

function useOutside(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) close() }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [open, close])
  return ref
}

export default function Layout() {
  const { live, isActive, backendOnline, socket, refresh } = useLive()
  const prefs = usePrefs()
  const toast = useToast()
  const location = useLocation()
  const navigate = useNavigate()
  const ex = live?.execution
  const [drillsOpen, setDrillsOpen] = useState(false)
  const [bellOpen, setBellOpen] = useState(false)
  const [seenId, setSeenId] = useState<number>(() => { try { return Number(localStorage.getItem('raidos-seen') ?? 0) } catch { return 0 } })
  const drillsRef = useOutside(drillsOpen, () => setDrillsOpen(false))
  const navRef = useRef<HTMLElement>(null)
  const [bar, setBar] = useState({ left: 0, width: 0 })
  useLayoutEffect(() => {
    const place = () => {
      const el = navRef.current?.querySelector<HTMLElement>('[aria-current="page"]')
      if (el) setBar({ left: el.offsetLeft + 6, width: el.offsetWidth - 12 })
    }
    place()
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [location.pathname])
  const bellRef = useOutside(bellOpen, () => setBellOpen(false))

  const pageIndex = Math.max(0, NAV.findIndex(n => (n.end ? location.pathname === n.to : location.pathname.startsWith(n.to))))
  const page = NAV[pageIndex]
  const counter = `${String(pageIndex + 1).padStart(2, '0')}/${String(NAV.length).padStart(2, '0')}`
  const alerts = (live?.recovery_events ?? []).slice(0, 12)
  const unread = alerts.filter(a => a.id > seenId).length

  // ---- sounds on real events ----
  const prev = useRef<{ status?: string; lastEvent?: number }>({})
  useEffect(() => {
    const status = ex?.status
    const lastEvent = live?.recovery_events[0]?.id
    const p = prev.current
    if (p.status && status === 'WAITING_RECONNECT' && p.status !== 'WAITING_RECONNECT') sfx.alarm()
    if (p.lastEvent !== undefined && lastEvent && lastEvent !== p.lastEvent) {
      const d = live?.recovery_events[0]?.decision
      if (d === 'REROUTE') sfx.plan_b()
      else if (d === 'RESTART') sfx.alarm()
      else if (d && ['RESUME', 'COMPLETE', 'RETRY', 'WAIT', 'ROLLBACK'].includes(d)) sfx.recover()
    }
    prev.current = { status, lastEvent }
  }, [ex?.status, live?.recovery_events, live])

  useEffect(() => {
    const h = (e: MouseEvent) => { if ((e.target as HTMLElement).closest('.btn, nav a')) sfx.click() }
    document.addEventListener('click', h)
    return () => document.removeEventListener('click', h)
  }, [])

  const run = async (fn: () => Promise<{ message: string }>) => {
    try { const r = await fn(); toast(r.message); refresh() } catch (e) { toast(errorMessage(e), 'error'); sfx.error() }
  }
  const quickStart = async () => {
    try {
      const wfs = await api.workflows()
      const wf = wfs.find(w => w.is_sample) ?? wfs[0]
      if (!wf) return
      const r = await api.start(wf.id, true)
      toast(r.message); await refresh(); navigate('/monitor')
    } catch (e) { toast(errorMessage(e), 'error'); sfx.error() }
  }
  const drill = async (type: string, label: string) => {
    setDrillsOpen(false)
    if (!ex) return
    try { await api.chaosInjectLive(type, ex.id); toast(`Drill: ${label}`, 'warn'); refresh(); navigate('/monitor') }
    catch (e) { toast(errorMessage(e), 'error') }
  }
  const openBell = () => {
    setBellOpen(o => !o)
    const top = alerts[0]?.id ?? 0
    setSeenId(top)
    try { localStorage.setItem('raidos-seen', String(top)) } catch { /* private mode */ }
  }

  return (
    <div className="relative flex h-full flex-col overflow-hidden">
      <SkyWorld />
      <BootGate />
      <div aria-hidden className="crt-soft pointer-events-none fixed inset-0 z-[60]" />

      {/* ---------- two-line pixel title (like the reference header) ---------- */}
      <header className="relative z-10 flex shrink-0 items-start justify-between px-6 pt-4">
        <PixelSquares />
        <Link to="/" className="relative flex flex-col items-center text-center">
          <span className="ink-shake inline-block [filter:drop-shadow(3px_3px_0_#000)]"><span className="ink-title font-brush text-[44px] font-normal uppercase leading-none tracking-[.04em]" style={inkTitleStyle()}>RaidOS</span></span>
          <span className="mt-1.5 font-display text-[22px] font-extrabold lowercase leading-none tracking-wide text-[#E8301F] [text-shadow:2px_2px_0_#000]"><Typewriter text="self-healing raid automation" delay={400} speed={45} /></span>
        </Link>
        <PixelSquares flip />
      </header>

      {/* ---------- the framed screen ---------- */}
      <div className="relative z-10 mx-6 mt-3 flex min-h-0 flex-1 flex-col border border-ink-600 bg-black/35 backdrop-blur-[1px]">
        <FrameDraw />
        <span className="bracket -left-px -top-px border-l-2 border-t-2" /><span className="bracket -right-px -top-px border-r-2 border-t-2" />
        <span className="bracket -bottom-px -left-px border-b-2 border-l-2" /><span className="bracket -bottom-px -right-px border-b-2 border-r-2" />

        {/* menu bar */}
        <div className="flex shrink-0 items-center gap-1 border-b border-ink-700 px-4 py-2.5">
          <span className="mr-2 font-pixel text-[16px] leading-none text-slate-100">≡</span>
          <nav ref={navRef} aria-label="Main navigation" className="relative flex min-w-0 flex-1 items-center gap-x-0.5 overflow-x-auto whitespace-nowrap pb-1.5 [scrollbar-width:none]">
            {/* sliding underline: glides to the active menu item */}
            <span aria-hidden className="absolute bottom-0 h-[2px] bg-[#E8301F] shadow-[0_0_8px_#E8301F] transition-all duration-300 ease-out" style={{ left: bar.left, width: bar.width, opacity: bar.width ? 1 : 0 }} />
            {NAV.map(({ to, label, end, live: showLive }) => (
              <NavLink key={to} to={to} end={end}
                className={({ isActive: a }) => `relative px-2 py-0.5 font-pixel text-[11.5px] uppercase tracking-wider transition ${a ? 'text-slate-100' : 'text-slate-500 hover:text-slate-200'}`}>
                {() => (
                  <>
                    {label}
                    {showLive && isActive && <span className="ml-1 inline-block h-1.5 w-1.5 animate-pulse bg-[#E8301F] align-middle" />}
                  </>
                )}
              </NavLink>
            ))}
          </nav>
          <div className="ml-3 hidden shrink-0 items-center gap-3 xl:flex">
            <span className="h-px w-24 bg-ink-600" />
            <span className="font-pixel text-[12px] uppercase tracking-wider text-slate-100">{page.label}</span>
          </div>
        </div>

        {/* offline / degraded notices */}
        {!backendOnline && (
          <div className="mx-4 mt-3 flex items-center gap-3 border border-rose-400 bg-rose-900 px-4 py-2">
            <Mascot mood="worried" size={40} bob={false} />
            <p className="text-[13.5px] text-rose-300">
              Can't reach the RaidOS engine. Your runs are safe in the journal and nothing is sent to the game while it's away.
              This screen reconnects by itself, and every run is reconciled before it continues.
            </p>
          </div>
        )}
        {backendOnline && socket !== 'open' && (
          <div className="mx-4 mt-3 border border-amber-400/60 bg-amber-900 px-3 py-1 font-pixel text-[11px] uppercase text-amber-300">
            Live updates lost · using backup refresh while reconnecting
          </div>
        )}

        {/* page */}
        <main className="min-h-0 flex-1 overflow-auto px-5 py-4">
          <div key={location.pathname} className="page-enter"><Outlet /></div>
        </main>

        {/* footer: NAME ───── 03/10 */}
        <div className="flex shrink-0 items-center gap-4 px-4 pb-2.5 pt-1">
          <span className="font-pixel text-[11.5px] uppercase tracking-wider text-[#E8301F]">RaidOS</span>
          <span className="h-px flex-1 bg-ink-600" />
          <span className="font-pixel text-[11.5px] tracking-wider text-slate-400">{counter}</span>
        </div>
      </div>

      {/* ---------- bottom strip: tagline + controls ---------- */}
      <footer className="relative z-20 flex shrink-0 flex-wrap items-center justify-between gap-3 px-6 py-3">
        <p className="text-[15px] font-semibold leading-tight text-slate-100">
          Reliable gaming automation<br /><span className="text-slate-400">with intelligent crash recovery</span>
        </p>

        <div className="flex flex-wrap items-center gap-2">
          {ex && <span className="hidden items-center gap-2 xl:flex"><span className="max-w-[180px] truncate text-[13px] text-slate-300">{ex.workflow_name}</span><Badge value={ex.status} /></span>}
          {!isActive && <button className="btn-primary" onClick={quickStart}><Play size={14} /> Quick start</button>}
          {isActive && ex?.status === 'RUNNING' && <button className="btn-ghost" onClick={() => run(() => api.pause(ex.id))}><PauseCircle size={14} /> Pause</button>}
          {isActive && ex?.status === 'PAUSED' && <button className="btn-success" onClick={() => run(() => api.resume(ex.id))}><PlayCircle size={14} /> Resume</button>}
          {isActive && <button className="btn-ghost" onClick={() => run(() => api.stop(ex!.id))}><Square size={13} /> Stop</button>}

          {prefs.show_drills && (
            <div ref={drillsRef} className="relative">
              <button className="btn-warn" disabled={!isActive} onClick={() => setDrillsOpen(o => !o)} title={isActive ? 'Cause a failure on purpose' : 'Start a run to use drills'}><Zap size={14} /> Drills</button>
              {drillsOpen && (
                <div className="pop-in absolute bottom-11 right-0 z-30 w-64 border border-ink-600 bg-ink-900 p-2 shadow-note">
                  <div className="label px-2 pb-1">Cause a failure on purpose</div>
                  {DRILLS.map(([type, label]) => (
                    <button key={type} onClick={() => drill(type, label)} className="arrow-list block w-full px-2 py-1.5 text-left text-[13.5px] text-slate-200 hover:bg-ink-800">
                      <span className="mr-2 text-[#E8301F]">→</span>{label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div ref={bellRef} className="relative">
            <button className="btn-ghost relative !px-2" onClick={openBell} aria-label="Notifications"><Bell size={15} />
              {unread > 0 && <span className="absolute -right-2 -top-2 grid h-5 min-w-5 place-items-center border border-black bg-[#E8301F] px-1 font-pixel text-[10px] text-white">{unread}</span>}
            </button>
            {bellOpen && (
              <div className="pop-in absolute bottom-11 right-0 z-30 w-80 border border-ink-600 bg-ink-900 p-2 shadow-note">
                <div className="flex items-center justify-between px-2 pb-1"><span className="label">What RaidOS handled</span><Link to="/sessions" onClick={() => setBellOpen(false)} className="font-pixel text-[11px] uppercase text-[#FF6A5C]">all →</Link></div>
                {alerts.length === 0 ? <p className="px-2 py-4 text-center text-[13.5px] text-slate-500">All quiet. Nothing went wrong.</p> : (
                  <ul className="max-h-80 space-y-1 overflow-auto">
                    {alerts.map(a => (
                      <li key={a.id} className="px-2 py-1.5 hover:bg-ink-800">
                        <div className="flex items-center gap-2"><Badge value={a.decision} /><span className="font-mono text-[10.5px] text-slate-500">{timeOf(a.created_at)}</span></div>
                        <p className="mt-0.5 text-[13px] leading-snug text-slate-300">{a.reason}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          <button className="btn-ghost !px-2" onClick={() => prefs.set({ sound: !prefs.sound })} aria-label={prefs.sound ? 'Mute sounds' : 'Turn sounds on'} title="Sound effects">
            {prefs.sound ? <Volume2 size={15} /> : <VolumeX size={15} />}
          </button>
          <Link to="/settings" className="btn-ghost !px-2" aria-label="Settings"><Gear size={15} /></Link>
          <button className="btn-danger" onClick={() => run(api.emergencyStop)} disabled={!isActive} title="Stop every run immediately"><OctagonX size={14} /> Stop all</button>
          <span className={`ml-1 flex items-center gap-1.5 font-pixel text-[10.5px] uppercase ${backendOnline ? 'text-emerald-300' : 'text-rose-300'}`}>
            <span className={`h-2 w-2 ${backendOnline ? 'bg-emerald-400' : 'bg-rose-400'}`} />{backendOnline ? 'online' : 'offline'}
          </span>
        </div>
      </footer>

      <CelebrationLayer live={live} />
      <VictoryBanner live={live} />
    </div>
  )
}
