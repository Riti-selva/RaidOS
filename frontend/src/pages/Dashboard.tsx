// Overview: totals, current run, guided demo, live architecture, recent runs, quick start.
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Network,
  Activity, CheckCircle2, Database, FlaskConical, GitBranch, LifeBuoy, Play, Server, Swords, XCircle,
} from 'lucide-react'
import { api, errorMessage } from '../services/api'
import { useLive } from '../context/LiveContext'
import { useToast } from '../context/ToastContext'
import type { DashboardStats, ExecutionSummary, Workflow } from '../types'
import { Badge, Empty, KV, PageHeader, Panel, Progress, StatCard } from '../components/ui'
import SimulatorPanel from '../components/SimulatorPanel'
import ArchitectureDiagram from '../components/ArchitectureDiagram'
import DemoChecklist from '../components/DemoChecklist'
import { dateTimeOf, duration, percent } from '../utils/format'

export default function Dashboard() {
  const [stats, setStats] = useState<DashboardStats | null>(null)
  const [recent, setRecent] = useState<ExecutionSummary[]>([])
  const [workflows, setWorkflows] = useState<Workflow[]>([])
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

  const sample = workflows.find(w => w.is_sample) ?? workflows[0]
  const quickStart = async () => {
    if (!sample) return
    try {
      const r = await api.start(sample.id, true)
      toast(r.message)
      await refresh()
      navigate('/monitor')
    } catch (e) { toast(errorMessage(e), 'error') }
  }

  const ex = live?.execution
  return (
    <div>
      <PageHeader title="Overview" subtitle="Verified-state automation for simulated raid routines. Every action is journaled, proven, and reconciled after failures - never blindly replayed."
        actions={<>
          <button className="btn-ghost" onClick={() => navigate('/builder')}><GitBranch size={14} /> Open builder</button>
          <button className="btn-primary" onClick={quickStart} disabled={isActive || !sample}>
            <Play size={14} /> Quick Start: {sample?.name ?? 'sample workflow'}
          </button>
        </>} />

      {error && <div className="mb-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">{error}</div>}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Workflows" value={stats?.total_workflows ?? '—'} icon={<GitBranch size={15} />} hint={`${stats?.total_executions ?? 0} executions`} />
        <StatCard label="Raids executed" value={stats?.total_raids ?? '—'} icon={<Swords size={15} />} />
        <StatCard label="Successful raids" value={stats?.successful_raids ?? '—'} icon={<CheckCircle2 size={15} />} accent="text-emerald-300" />
        <StatCard label="Failed raids" value={stats?.failed_raids ?? '—'} icon={<XCircle size={15} />} accent="text-rose-300" hint="0-star battles" />
        <StatCard label="Recovery events" value={stats?.recovery_count ?? '—'} icon={<LifeBuoy size={15} />} accent="text-amber-300" />
        <StatCard label="Chaos tests" value={stats ? `${stats.chaos_tests_passed}/${stats.chaos_tests_total}` : '—'} icon={<FlaskConical size={15} />} hint="passed / run" accent="text-violet-300" />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Panel title="Current workflow" icon={<Activity size={15} />} className="xl:col-span-2"
          actions={ex && <button className="btn-ghost" onClick={() => navigate('/monitor')}>Open live run</button>}>
          {!ex ? <Empty>No workflow has run yet. Press <b>Quick Start</b> to run the 10-raid sample.</Empty> : (
            <div className="grid gap-5 md:grid-cols-2">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-display text-lg font-semibold text-slate-100">{ex.workflow_name}</span>
                  <Badge value={`v${ex.version_number}`} tone="violet" dot={false} raw />
                  <Badge value={ex.status} />
                </div>
                <div className="mt-1 mono text-slate-500">{ex.id}</div>
                <div className="mt-4 flex items-end justify-between">
                  <span className="label">Raid progress</span>
                  <span className="text-sm tabular-nums text-slate-300">{ex.raids_completed}/{ex.total_raids}</span>
                </div>
                <div className="mt-2"><Progress value={percent(ex.raids_completed, ex.total_raids)} tone="bg-emerald-500" /></div>
                {ex.pause_reason && <div className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[12.5px] text-amber-200">{ex.pause_reason}</div>}
              </div>
              <div>
                <KV k="Current step">{live?.current_node?.label ?? '—'}</KV>
                <KV k="Current raid">{ex.current_raid} of {ex.total_raids}</KV>
                <KV k="Recovery events">{ex.recovery_count}</KV>
                <KV k="Connection"><Badge value={live?.session?.connection_status} /></KV>
                <KV k="Game session"><Badge value={live?.session?.session_status} /></KV>
                <KV k="Running for">{duration(ex.started_at, ex.ended_at)}</KV>
              </div>
            </div>
          )}
        </Panel>

        <Panel title="System status" icon={<Server size={15} />}>
          <KV k="Backend"><Badge value={stats ? 'ONLINE' : 'OFFLINE'} /></KV>
          <KV k="Database"><span className="flex items-center gap-1.5 text-xs"><Database size={12} />{stats?.system.database ?? '—'}</span></KV>
          <KV k="Simulator link"><Badge value={String(stats?.system.simulator_network ?? '—')} /></KV>
          <KV k="Raid limit">{stats?.system.max_raids ?? '—'} per workflow</KV>
          <KV k="Max recovery attempts">{stats?.system.max_recovery_attempts ?? '—'}</KV>
          <p className="mt-3 text-[11px] leading-relaxed text-slate-500">{stats?.system.mode}</p>
        </Panel>
      </div>

      <div className="mt-4"><DemoChecklist live={live} stats={stats} /></div>

      <Panel title="System architecture" icon={<Network size={15} />} className="mt-4" bodyClass="p-3"
        actions={<span className="text-[11px] text-slate-500">Live: lines turn red when a link is down · busy module outlined in clay · click a box to open its page</span>}>
        <ArchitectureDiagram backendOnline={backendOnline} socketOpen={socket === 'open'}
          simUp={(live?.simulator ?? stats?.simulator)?.network_up ?? true} status={isActive ? live?.execution.status : undefined} />
      </Panel>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Panel title="Recent executions" className="xl:col-span-2" bodyClass="p-0"
          actions={<button className="btn-ghost" onClick={() => navigate('/history')}>Open journal</button>}>
          {recent.length === 0 ? <div className="p-4"><Empty>No executions yet</Empty></div> : (
            <table className="w-full text-left text-[13px]">
              <thead className="text-[11px] uppercase tracking-wider text-slate-500">
                <tr className="border-b border-ink-700"><th className="px-4 py-2 font-medium">Execution</th><th className="font-medium">Workflow</th><th className="font-medium">Raids</th><th className="font-medium">Recoveries</th><th className="font-medium">Started</th><th className="pr-4 font-medium">Status</th></tr>
              </thead>
              <tbody>
                {recent.map(r => (
                  <tr key={r.id} className="border-b border-ink-800 last:border-0">
                    <td className="px-4 py-2 mono text-slate-400">{r.id}</td>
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
        <SimulatorPanel sim={live?.simulator ?? stats?.simulator} onChange={load} />
      </div>
    </div>
  )
}
