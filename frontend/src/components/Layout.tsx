// App shell ("Sky Arena"): night-sky sidebar, top toolbar (run controls, drills,
// notifications, sound, settings), offline mode, page transitions and effects.
import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Bell, OctagonX, PauseCircle, Play, PlayCircle, Settings as Gear, Square, Volume2, VolumeX, Wifi, WifiOff, Zap } from 'lucide-react'
import { useLive } from '../context/LiveContext'
import { usePrefs } from '../context/PrefsContext'
import { useToast } from '../context/ToastContext'
import { api, errorMessage } from '../services/api'
import { Badge } from './ui'
import Mascot from './art/Mascot'
import { narrate } from './art/Narrator'
import { CelebrationLayer } from './art/Effects'
import SkyWorld, { NightSky } from './art/SkyWorld'
import VictoryBanner from './art/VictoryBanner'
import { sfx } from '../utils/sfx'
import { timeOf } from '../utils/format'

const NAV = [
  { to: '/', label: 'Home', emoji: '🏰', color: '#FF8A1F', end: true },
  { to: '/monitor', label: 'Live Arena', emoji: '⚔️', color: '#FF4D61', live: true },
  { to: '/builder', label: 'Workflows', emoji: '🧩', color: '#8E5BFF' },
  { to: '/companion', label: 'Real Game', emoji: '📱', color: '#2F9BFF' },
  { to: '/autopilot', label: 'Autopilot', emoji: '🤖', color: '#2FB84F' },
  { to: '/sessions', label: 'Recovery', emoji: '🛟', color: '#1FC2B2' },
  { to: '/scenarios', label: 'Safety Drills', emoji: '🧪', color: '#E04BB5' },
  { to: '/shield', label: 'Shield', emoji: '🛡️', color: '#16893A' },
  { to: '/history', label: 'Reports', emoji: '📜', color: '#FFC21A' },
  { to: '/settings', label: 'Settings', emoji: '⚙️', color: '#7787AB' },
]

const DRILLS = [
  ['network_disconnect', '📶', 'Wi-Fi drops'],
  ['backend_restart', '💥', 'App crash after a tap'],
  ['delayed_response', '🐢', 'Lag spike'],
  ['server_maintenance', '🛠️', 'Server maintenance'],
  ['deploy_rejected', '⌛', 'Base expires (Plan B)'],
  ['unexpected_popup', '🎁', 'Offer pop-up'],
  ['dry_spell', '🌵', 'Dry spell'],
  ['unknown_state', '❓', 'Unknown state'],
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
  const netUp = live?.simulator.network_up ?? true
  const mood = narrate(isActive ? live : null).mood
  const [drillsOpen, setDrillsOpen] = useState(false)
  const [bellOpen, setBellOpen] = useState(false)
  const [seenId, setSeenId] = useState<number>(() => { try { return Number(localStorage.getItem('raidos-seen') ?? 0) } catch { return 0 } })
  const drillsRef = useOutside(drillsOpen, () => setDrillsOpen(false))
  const bellRef = useOutside(bellOpen, () => setBellOpen(false))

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
      else if (d === 'RESUME' || d === 'COMPLETE' || d === 'RETRY' || d === 'WAIT') sfx.recover()
    }
    prev.current = { status, lastEvent }
  }, [ex?.status, live?.recovery_events, live])

  // ---- subtle click sound on every game button ----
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
    <div className="flex h-full">
      {/* ---------- night-sky sidebar ---------- */}
      <aside className="relative flex w-60 shrink-0 flex-col justify-between overflow-hidden border-r-4 border-[#0E1430] p-3.5 text-white">
        <NightSky />
        <div className="relative flex min-h-0 flex-col gap-4">
          <Link to="/" className="flex items-center gap-2 px-1">
            <div className="rounded-2xl bg-white/10 p-1"><Mascot mood={isActive ? mood : 'happy'} size={46} /></div>
            <div className="flex flex-col">
              <span className="font-display text-[27px] leading-none tracking-wide text-white [text-shadow:0_3px_0_#C25600]">RaidOS</span>
              <span className="mt-1 text-[10.5px] font-bold text-[#B9CCEC]">raids that heal themselves</span>
            </div>
          </Link>
          <nav aria-label="Main navigation" className="flex flex-col gap-1 overflow-y-auto pr-1">
            {NAV.map(({ to, label, emoji, color, end, live: showLive }) => (
              <NavLink key={to} to={to} end={end}
                className={({ isActive: a }) => `hover-wiggle group flex items-center justify-between rounded-2xl border-2 px-2 py-1.5 text-[14px] font-extrabold transition duration-150 ${a ? 'translate-x-1 border-white/80 bg-white text-navy shadow-chunky' : 'border-transparent text-white/90 hover:border-white/20 hover:bg-white/10'}`}>
                {({ isActive: a }) => (
                  <>
                    <span className="flex items-center gap-2.5">
                      <span className="wiggle-target grid h-8 w-8 place-items-center rounded-xl border-2 border-b-4 text-[16px]"
                        style={{ background: color, borderColor: 'rgba(0,0,0,.25)', boxShadow: a ? `0 0 14px ${color}88` : undefined }}>{emoji}</span>
                      {label}
                    </span>
                    {showLive && isActive && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#FF4D61] px-2 py-0.5 text-[10px] font-black uppercase text-white">
                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />live
                      </span>
                    )}
                  </>
                )}
              </NavLink>
            ))}
          </nav>
        </div>
        <div className="relative mt-3 rounded-2xl border-2 border-white/15 bg-white/10 p-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[12.5px] font-extrabold">🏘️ Demo Village</span>
            <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-black uppercase ${backendOnline ? 'bg-[#2FB84F]' : 'bg-[#FF4D61]'}`}>
              <span className="h-1.5 w-1.5 rounded-full bg-white" />{backendOnline ? 'online' : 'offline'}
            </span>
          </div>
          <p className={`mt-1 flex items-center gap-1 text-[11px] font-bold ${netUp ? 'text-[#B9CCEC]' : 'text-[#FF8C99]'}`}>
            {netUp ? <Wifi size={12} /> : <WifiOff size={12} />} game link {netUp ? 'connected' : 'down'}
          </p>
        </div>
      </aside>

      {/* ---------- sky world + toolbar + pages ---------- */}
      <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
        <SkyWorld />
        <header className="relative z-20 flex h-16 shrink-0 items-center justify-between gap-3 px-5">
          <div className="flex min-w-0 items-center gap-2 rounded-2xl border-2 border-white/70 bg-white/90 px-3 py-1.5 text-[13px] shadow-paper backdrop-blur">
            {ex ? (
              <>
                <span className="truncate font-display text-[16px] tracking-wide text-slate-100">{ex.workflow_name}</span>
                <Badge value={ex.status} />
                <span className="hidden font-mono text-[12px] text-slate-400 lg:inline">⚔️ {ex.current_raid}/{ex.total_raids} · 🏆 {ex.raids_completed}</span>
              </>
            ) : <span className="font-bold text-slate-400">Ready for battle</span>}
          </div>

          {/* toolbar */}
          <div className="flex items-center gap-1.5 rounded-2xl border-2 border-white/70 bg-white/90 p-1.5 shadow-paper backdrop-blur">
            {!isActive && <button className="btn-primary !py-1" onClick={quickStart}><Play size={15} /> Quick Start</button>}
            {isActive && ex?.status === 'RUNNING' && <button className="btn-ghost !py-1" onClick={() => run(() => api.pause(ex.id))}><PauseCircle size={15} /> Pause</button>}
            {isActive && ex?.status === 'PAUSED' && <button className="btn-success !py-1" onClick={() => run(() => api.resume(ex.id))}><PlayCircle size={15} /> Resume</button>}
            {isActive && <button className="btn-ghost !py-1" onClick={() => run(() => api.stop(ex!.id))}><Square size={14} /> Stop</button>}

            {prefs.show_drills && (
              <div ref={drillsRef} className="relative">
                <button className="btn-warn !py-1" disabled={!isActive} onClick={() => setDrillsOpen(o => !o)} title={isActive ? 'Cause a failure on purpose' : 'Start a run to use drills'}><Zap size={15} /> Drills</button>
                {drillsOpen && (
                  <div className="pop-in absolute right-0 top-11 z-30 w-60 rounded-2xl border-2 border-ink-700 bg-white p-2 shadow-note">
                    <div className="px-2 pb-1 text-[11px] font-black uppercase text-slate-500">Cause a failure on purpose</div>
                    {DRILLS.map(([type, emoji, label]) => (
                      <button key={type} onClick={() => drill(type, label)} className="flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left text-[13px] font-bold text-slate-200 hover:bg-ink-800">
                        <span className="text-[18px]">{emoji}</span>{label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div ref={bellRef} className="relative">
              <button className="btn-ghost relative !px-2 !py-1" onClick={openBell} aria-label="Notifications"><Bell size={16} />
                {unread > 0 && <span className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full border-2 border-white bg-[#FF4D61] px-1 text-[10px] font-black text-white">{unread}</span>}
              </button>
              {bellOpen && (
                <div className="pop-in absolute right-0 top-11 z-30 w-80 rounded-2xl border-2 border-ink-700 bg-white p-2 shadow-note">
                  <div className="flex items-center justify-between px-2 pb-1"><span className="text-[11px] font-black uppercase text-slate-500">What RaidOS handled</span><Link to="/sessions" onClick={() => setBellOpen(false)} className="text-[12px] font-bold text-indigo-300">all →</Link></div>
                  {alerts.length === 0 ? <p className="px-2 py-4 text-center text-[13px] font-bold text-slate-500">All quiet. Nothing went wrong. 🎉</p> : (
                    <ul className="max-h-80 space-y-1 overflow-auto">
                      {alerts.map(a => (
                        <li key={a.id} className="rounded-xl px-2 py-1.5 hover:bg-ink-800">
                          <div className="flex items-center gap-2"><Badge value={a.decision} /><span className="font-mono text-[10.5px] text-slate-500">{timeOf(a.created_at)}</span></div>
                          <p className="mt-0.5 text-[12px] font-semibold leading-snug text-slate-300">{a.reason}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            <button className="btn-ghost !px-2 !py-1" onClick={() => prefs.set({ sound: !prefs.sound })} aria-label={prefs.sound ? 'Mute sounds' : 'Turn sounds on'} title="Sound effects">
              {prefs.sound ? <Volume2 size={16} /> : <VolumeX size={16} />}
            </button>
            <Link to="/settings" className="btn-ghost !px-2 !py-1" aria-label="Settings"><Gear size={16} /></Link>
            <button className="btn-danger !py-1" onClick={() => run(api.emergencyStop)} disabled={!isActive} title="Stop every run immediately"><OctagonX size={15} /> Stop all</button>
          </div>
        </header>

        {/* offline mode: the backend is unreachable */}
        {!backendOnline && (
          <div className="relative z-10 mx-5 mb-2 flex items-center gap-3 rounded-2xl border-[3px] border-[#B81F33] bg-[#FFE6EA] px-4 py-2 shadow-paper">
            <Mascot mood="worried" size={44} bob={false} />
            <div className="text-[13px] font-bold text-[#B81F33]">
              Can't reach the RaidOS engine. Your runs are safe in the journal; nothing is sent to the game while it's away.
              Retrying automatically. When it's back, every run is reconciled before acting.
            </div>
          </div>
        )}
        {backendOnline && socket !== 'open' && (
          <div className="relative z-10 mx-5 mb-2 rounded-xl bg-[#FFF7D6] px-3 py-1 text-[12px] font-bold text-[#A86A00]">
            📡 Live updates lost; using the backup refresh every few seconds while reconnecting.
          </div>
        )}

        <main className="relative z-10 min-h-0 flex-1 overflow-auto px-5 pb-8 pt-1">
          <div key={location.pathname} className="page-enter">
            <Outlet />
          </div>
        </main>
        <CelebrationLayer live={live} />
        <VictoryBanner live={live} />
      </div>
    </div>
  )
}
