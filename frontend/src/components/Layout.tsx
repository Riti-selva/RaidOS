// App shell ("Sky Arena"): night-sky sidebar with game-tile navigation,
// animated sky world behind every page, page transitions and global celebrations.
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { OctagonX, Wifi, WifiOff } from 'lucide-react'
import { useLive } from '../context/LiveContext'
import { useToast } from '../context/ToastContext'
import { api, errorMessage } from '../services/api'
import { Badge } from './ui'
import Mascot from './art/Mascot'
import { narrate } from './art/Narrator'
import { CelebrationLayer } from './art/Effects'
import SkyWorld, { NightSky } from './art/SkyWorld'
import VictoryBanner from './art/VictoryBanner'

const NAV = [
  { to: '/', label: 'Command Center', emoji: '🏰', color: '#FF8A1F', end: true },
  { to: '/builder', label: 'Workflows', emoji: '🧩', color: '#8E5BFF' },
  { to: '/monitor', label: 'Live Arena', emoji: '⚔️', color: '#FF4D61', live: true },
  { to: '/sessions', label: 'Recovery', emoji: '🛟', color: '#2F9BFF' },
  { to: '/scenarios', label: 'Scenario Lab', emoji: '🧪', color: '#1FC2B2' },
  { to: '/autopilot', label: 'Autopilot', emoji: '🤖', color: '#2FB84F' },
  { to: '/history', label: 'Reports', emoji: '📜', color: '#FFC21A' },
]

export default function Layout() {
  const { live, isActive, backendOnline, socket, refresh } = useLive()
  const toast = useToast()
  const location = useLocation()
  const ex = live?.execution
  const netUp = live?.simulator.network_up ?? true
  const mood = narrate(isActive ? live : null).mood

  const emergencyStop = async () => {
    try {
      const r = await api.emergencyStop()
      toast(r.message, 'warn')
      refresh()
    } catch (e) { toast(errorMessage(e), 'error') }
  }

  return (
    <div className="flex h-full">
      {/* ---------- night-sky sidebar ---------- */}
      <aside className="relative flex w-64 shrink-0 flex-col justify-between overflow-hidden border-r-4 border-[#0E1430] p-4 text-white">
        <NightSky />
        <div className="relative flex flex-col gap-5">
          <div className="flex items-center gap-2 px-1">
            <div className="rounded-2xl bg-white/10 p-1"><Mascot mood={isActive ? mood : 'happy'} size={50} /></div>
            <div className="flex flex-col">
              <span className="font-display text-[28px] leading-none tracking-wide text-white [text-shadow:0_3px_0_#C25600]">RaidOS</span>
              <span className="mt-1 text-[11px] font-bold text-[#B9CCEC]">self-healing raid automation</span>
            </div>
          </div>
          <nav aria-label="Main navigation" className="flex flex-col gap-1.5">
            {NAV.map(({ to, label, emoji, color, end, live: showLive }) => (
              <NavLink key={to} to={to} end={end}
                className={({ isActive: a }) => `hover-wiggle group flex items-center justify-between rounded-2xl border-2 px-2.5 py-2 text-[14.5px] font-extrabold transition duration-150 ${a ? 'translate-x-1 border-white/80 bg-white text-navy shadow-chunky' : 'border-transparent text-white/90 hover:border-white/20 hover:bg-white/10'}`}>
                {({ isActive: a }) => (
                  <>
                    <span className="flex items-center gap-2.5">
                      <span className="wiggle-target grid h-9 w-9 place-items-center rounded-xl border-2 border-b-4 text-[18px]"
                        style={{ background: color, borderColor: 'rgba(0,0,0,.25)', boxShadow: a ? `0 0 14px ${color}88` : undefined }}>{emoji}</span>
                      {label}
                    </span>
                    {showLive && isActive && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#FF4D61] px-2 py-0.5 text-[10.5px] font-black uppercase text-white">
                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />live
                      </span>
                    )}
                  </>
                )}
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="relative flex flex-col gap-3">
          <div className="rounded-2xl border-2 border-white/15 bg-white/10 p-3 backdrop-blur-sm">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-extrabold">🏘️ Demo Village</span>
              <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-black uppercase ${backendOnline ? 'bg-[#2FB84F]' : 'bg-[#FF4D61]'}`}>
                <span className="h-1.5 w-1.5 rounded-full bg-white" />{backendOnline ? 'online' : 'offline'}
              </span>
            </div>
            <p className={`mt-1.5 flex items-center gap-1 text-[11.5px] font-bold ${netUp ? 'text-[#B9CCEC]' : 'text-[#FF8C99]'}`}>
              {netUp ? <Wifi size={12} /> : <WifiOff size={12} />} game link {netUp ? 'connected' : 'down'}
            </p>
          </div>
          <p className="px-1 text-[10.5px] font-semibold leading-relaxed text-[#8EA3C8]">
            Prototype on a built-in mock game. RaidOS never touches a real game, account or purchase.
          </p>
        </div>
      </aside>

      {/* ---------- sky world + pages ---------- */}
      <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
        <SkyWorld />
        <header className="relative z-10 flex h-16 shrink-0 items-center justify-between gap-4 px-6">
          <div className="flex min-w-0 items-center gap-2.5 rounded-2xl border-2 border-white/70 bg-white/85 px-3 py-1.5 text-[13px] shadow-paper backdrop-blur">
            {ex ? (
              <>
                <span className="truncate font-display text-[16px] tracking-wide text-slate-100">{ex.workflow_name}</span>
                <Badge value={`v${ex.version_number}`} tone="violet" dot={false} raw />
                <Badge value={ex.status} />
                <span className="font-mono text-[12px] text-slate-400">⚔️ {ex.current_raid}/{ex.total_raids} · 🏆 {ex.raids_completed}</span>
              </>
            ) : <span className="font-bold text-slate-400">No runs yet. Hit Quick Start in the Command Center!</span>}
          </div>
          <div className="flex items-center gap-2">
            <Badge value={socket === 'open' ? '● Live updates' : 'Reconnecting UI'} tone={socket === 'open' ? 'green' : 'orange'} dot={false} raw />
            <button className="btn-danger" onClick={emergencyStop} disabled={!isActive} title="Stop every run immediately">
              <OctagonX size={15} /> Emergency stop
            </button>
          </div>
        </header>
        <main className="relative z-10 min-h-0 flex-1 overflow-auto px-6 pb-8 pt-2">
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
