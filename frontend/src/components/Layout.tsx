// App shell: sidebar navigation + top status bar.
import { NavLink, Outlet } from 'react-router-dom'
import {
  Activity, FlaskConical, GitBranch, History, LayoutDashboard, OctagonX, RadioTower, Wifi, WifiOff,
} from 'lucide-react'
import { useLive } from '../context/LiveContext'
import { useToast } from '../context/ToastContext'
import { api, errorMessage } from '../services/api'
import { Badge } from './ui'

const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/builder', label: 'Workflow Builder', icon: GitBranch },
  { to: '/monitor', label: 'Live Monitor', icon: Activity },
  { to: '/sessions', label: 'Session Continuity', icon: RadioTower },
  { to: '/chaos', label: 'Chaos Replay Lab', icon: FlaskConical },
  { to: '/history', label: 'Execution History', icon: History },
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
      <aside className="flex w-60 shrink-0 flex-col border-r border-ink-700 bg-ink-900/70">
        <div className="flex items-center gap-2.5 px-5 py-5">
          <div className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 text-sm font-bold text-white shadow-lg shadow-indigo-500/20">R</div>
          <div>
            <div className="text-[15px] font-semibold leading-tight text-slate-100">RaidOS</div>
            <div className="text-[11px] text-slate-500">Verified-state automation</div>
          </div>
        </div>
        <nav className="flex-1 space-y-0.5 px-3">
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end}
              className={({ isActive: a }) => `flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium transition ${a ? 'bg-indigo-500/15 text-indigo-200' : 'text-slate-400 hover:bg-ink-800 hover:text-slate-200'}`}>
              <Icon size={16} />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="m-3 rounded-lg border border-amber-500/20 bg-amber-500/5 p-3 text-[11px] leading-relaxed text-amber-200/80">
          <b className="text-amber-300">Simulator prototype.</b> Every raid, purchase and gem runs inside the built-in mock simulator. RaidOS never touches a real game, account or server.
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-ink-700 bg-ink-900/50 px-6 backdrop-blur">
          <div className="flex min-w-0 items-center gap-3 text-[13px]">
            {ex ? (
              <>
                <span className="text-slate-500">{isActive ? 'Active' : 'Last'} run</span>
                <span className="truncate font-medium text-slate-200">{ex.workflow_name}</span>
                <Badge value={`v${ex.version_number}`} tone="violet" dot={false} raw />
                <Badge value={ex.status} />
                <span className="text-slate-500">Raid {ex.current_raid}/{ex.total_raids}</span>
              </>
            ) : <span className="text-slate-500">No executions yet</span>}
          </div>
          <div className="flex items-center gap-2">
            <Badge value={backendOnline ? 'BACKEND ONLINE' : 'BACKEND OFFLINE'} tone={backendOnline ? 'green' : 'red'} />
            <Badge value={socket === 'open' ? 'LIVE' : 'WS ' + socket.toUpperCase()} tone={socket === 'open' ? 'blue' : 'orange'} />
            <span className={`flex items-center gap-1 text-xs ${netUp ? 'text-emerald-400' : 'text-rose-400'}`}>
              {netUp ? <Wifi size={14} /> : <WifiOff size={14} />} {netUp ? 'Sim link up' : 'Sim link down'}
            </span>
            <button className="btn-danger ml-2" onClick={emergencyStop} disabled={!isActive} title="Stop every execution immediately">
              <OctagonX size={14} /> Emergency Stop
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
