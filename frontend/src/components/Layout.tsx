// App shell in the "Field Journal" style: cream sidebar + parchment workspace.
import { NavLink, Outlet } from 'react-router-dom'
import {
  BookOpen, FlaskConical, GitBranch, LayoutDashboard, NotebookPen, OctagonX, PlayCircle, RotateCcw, Wifi, WifiOff,
} from 'lucide-react'
import { useLive } from '../context/LiveContext'
import { useToast } from '../context/ToastContext'
import { api, errorMessage } from '../services/api'
import { Badge } from './ui'

const NAV = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/builder', label: 'Workflows', icon: GitBranch },
  { to: '/monitor', label: 'Live Run', icon: PlayCircle, live: true },
  { to: '/sessions', label: 'Recovery', icon: RotateCcw },
  { to: '/history', label: 'Journal', icon: NotebookPen },
  { to: '/chaos', label: 'Chaos Lab', icon: FlaskConical },
]

export default function Layout() {
  const { live, isActive, backendOnline, socket, refresh } = useLive()
  const toast = useToast()
  const ex = live?.execution
  const netUp = live?.simulator.network_up ?? true

  const emergencyStop = async () => {
    try {
      const r = await api.emergencyStop()
      toast(r.message, 'warn')
      refresh()
    } catch (e) { toast(errorMessage(e), 'error') }
  }

  return (
    <div className="flex h-full">
      <aside className="flex w-56 shrink-0 flex-col justify-between border-r border-ink-700 bg-ink-900 p-4">
        <div className="flex flex-col gap-6">
          <div className="flex items-center gap-3 px-2 pt-1">
            <div className="grid h-9 w-9 place-items-center rounded-lg border border-clay/40 bg-indigo-900 text-indigo-300">
              <BookOpen size={19} />
            </div>
            <div className="flex flex-col">
              <span className="font-display text-lg font-semibold leading-none text-slate-100">RaidOS</span>
              <span className="mt-1 font-mono text-[11px] text-slate-400">v2 · Field Journal</span>
            </div>
          </div>
          <nav aria-label="Main navigation" className="flex flex-col gap-1">
            {NAV.map(({ to, label, icon: Icon, end, live: showLive }) => (
              <NavLink key={to} to={to} end={end}
                className={({ isActive: a }) => `flex items-center justify-between rounded-lg border px-3 py-2 text-[14px] font-medium transition duration-100 ${a ? 'border-clay/30 bg-indigo-900 text-indigo-300' : 'border-transparent text-slate-200 hover:bg-ink-800'}`}>
                <span className="flex items-center gap-3"><Icon size={17} />{label}</span>
                {showLive && isActive && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-900 px-1.5 py-0.5 font-mono text-[11px] text-emerald-300">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />1
                  </span>
                )}
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-2 rounded-lg border border-ink-700 bg-ink-950 p-3">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] text-slate-400">Mock village</span>
              <span className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[11px] font-medium ${backendOnline ? 'border-emerald-400/30 bg-emerald-900 text-emerald-300' : 'border-rose-400/30 bg-rose-900 text-rose-300'}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${backendOnline ? 'bg-emerald-400' : 'bg-rose-400'}`} />{backendOnline ? 'Synced' : 'Offline'}
              </span>
            </div>
            <div>
              <p className="text-[15px] font-semibold text-slate-100">Demo Village</p>
              <p className="mt-0.5 flex items-center gap-1 font-mono text-[11px] text-slate-400">
                {netUp ? <Wifi size={11} /> : <WifiOff size={11} />} simulator link {netUp ? 'up' : 'down'}
              </p>
            </div>
          </div>
          <p className="px-1 text-[11px] leading-relaxed text-slate-500">
            Simulator prototype. Raids, purchases and gems all happen in the built-in mock simulator, never a real game or account.
          </p>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-ink-700 bg-ink-900 px-6">
          <div className="flex min-w-0 items-center gap-3 text-[13px]">
            {ex ? (
              <>
                <span className="truncate font-display text-[17px] font-semibold text-slate-100">{ex.workflow_name}</span>
                <span className="rounded-[4px] border border-ink-700 bg-ink-800 px-1.5 py-0.5 font-mono text-[11px] text-slate-400">#{ex.id.replace('exec-', '').slice(0, 6).toUpperCase()}</span>
                <Badge value={`v${ex.version_number}`} tone="violet" dot={false} raw />
                <Badge value={ex.status} />
                <span className="font-mono text-[12px] text-slate-400">Raid {ex.current_raid}/{ex.total_raids}</span>
              </>
            ) : <span className="text-slate-500">No runs yet</span>}
          </div>
          <div className="flex items-center gap-2">
            <Badge value={socket === 'open' ? 'Live' : 'Socket ' + socket} tone={socket === 'open' ? 'green' : 'orange'} raw />
            <button className="btn-danger" onClick={emergencyStop} disabled={!isActive} title="Stop every execution immediately">
              <OctagonX size={14} /> Emergency stop
            </button>
          </div>
        </header>
        <main className="min-h-0 flex-1 overflow-auto px-6 py-6">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
