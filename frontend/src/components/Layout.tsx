// App shell (v3): cartoon sidebar with Raidy, run status bar and global celebrations.
import { NavLink, Outlet } from 'react-router-dom'
import { OctagonX, Wifi, WifiOff } from 'lucide-react'
import { useLive } from '../context/LiveContext'
import { useToast } from '../context/ToastContext'
import { api, errorMessage } from '../services/api'
import { Badge } from './ui'
import Mascot from './art/Mascot'
import { narrate } from './art/Narrator'
import { CelebrationLayer } from './art/Effects'

const NAV = [
  { to: '/', label: 'Command Center', emoji: '🏰', end: true },
  { to: '/builder', label: 'Workflows', emoji: '🧩' },
  { to: '/monitor', label: 'Live Arena', emoji: '⚔️', live: true },
  { to: '/sessions', label: 'Recovery', emoji: '🛟' },
  { to: '/scenarios', label: 'Scenario Lab', emoji: '🧪' },
  { to: '/autopilot', label: 'Autopilot', emoji: '🤖' },
  { to: '/history', label: 'Reports', emoji: '📜' },
]

export default function Layout() {
  const { live, isActive, backendOnline, socket, refresh } = useLive()
  const toast = useToast()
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
      <aside className="flex w-60 shrink-0 flex-col justify-between border-r border-ink-700 bg-ink-900 p-4">
        <div className="flex flex-col gap-5">
          <div className="flex items-center gap-2.5 px-1">
            <Mascot mood={isActive ? mood : 'happy'} size={46} />
            <div className="flex flex-col">
              <span className="font-display text-[21px] font-bold leading-none text-slate-100">RaidOS</span>
              <span className="mt-1 text-[11px] text-slate-500">self-healing raid automation</span>
            </div>
          </div>
          <nav aria-label="Main navigation" className="flex flex-col gap-1">
            {NAV.map(({ to, label, emoji, end, live: showLive }) => (
              <NavLink key={to} to={to} end={end}
                className={({ isActive: a }) => `group flex items-center justify-between rounded-xl border px-3 py-2 text-[14px] font-medium transition duration-100 ${a ? 'border-clay/40 bg-indigo-900 text-indigo-300 shadow-paper' : 'border-transparent text-slate-200 hover:bg-ink-800'}`}>
                <span className="flex items-center gap-2.5">
                  <span className="grid h-7 w-7 place-items-center rounded-lg bg-ink-800 text-[16px] transition group-hover:scale-110">{emoji}</span>
                  {label}
                </span>
                {showLive && isActive && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-900 px-1.5 py-0.5 font-mono text-[10.5px] text-emerald-300">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />live
                  </span>
                )}
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="flex flex-col gap-3">
          <div className="rounded-xl border border-ink-700 bg-ink-950 p-3">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-semibold text-slate-200">🏘️ Demo Village</span>
              <span className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10.5px] font-medium ${backendOnline ? 'border-emerald-400/30 bg-emerald-900 text-emerald-300' : 'border-rose-400/30 bg-rose-900 text-rose-300'}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${backendOnline ? 'bg-emerald-400' : 'bg-rose-400'}`} />{backendOnline ? 'online' : 'offline'}
              </span>
            </div>
            <p className={`mt-1.5 flex items-center gap-1 text-[11.5px] ${netUp ? 'text-slate-500' : 'text-rose-300'}`}>
              {netUp ? <Wifi size={12} /> : <WifiOff size={12} />} game link {netUp ? 'connected' : 'down'}
            </p>
          </div>
          <p className="px-1 text-[10.5px] leading-relaxed text-slate-500">
            Prototype on a built-in mock game. RaidOS never touches a real game, account or purchase.
          </p>
        </div>
      </aside>

      <div className="relative flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-ink-700 bg-ink-900 px-6">
          <div className="flex min-w-0 items-center gap-3 text-[13px]">
            {ex ? (
              <>
                <span className="truncate font-display text-[16px] font-semibold text-slate-100">{ex.workflow_name}</span>
                <Badge value={`v${ex.version_number}`} tone="violet" dot={false} raw />
                <Badge value={ex.status} />
                <span className="font-mono text-[12px] text-slate-400">raid {ex.current_raid}/{ex.total_raids} · {ex.raids_completed} done</span>
              </>
            ) : <span className="text-slate-500">No runs yet. Start one from the Command Center.</span>}
          </div>
          <div className="flex items-center gap-2">
            <Badge value={socket === 'open' ? 'Live updates' : 'Reconnecting UI'} tone={socket === 'open' ? 'green' : 'orange'} raw />
            <button className="btn-danger" onClick={emergencyStop} disabled={!isActive} title="Stop every run immediately">
              <OctagonX size={14} /> Emergency stop
            </button>
          </div>
        </header>
        <main className="min-h-0 flex-1 overflow-auto px-6 py-6">
          <Outlet />
        </main>
        <CelebrationLayer live={live} />
      </div>
    </div>
  )
}
