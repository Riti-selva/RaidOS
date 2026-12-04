// Live Run (WebSocket driven): raid timeline, emulator view, journal and recovery.
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  PauseCircle, Play, PlayCircle, PlugZap, RotateCcw, ShieldAlert, Square, WifiOff,
} from 'lucide-react'
import { api, errorMessage } from '../services/api'
import { useLive } from '../context/LiveContext'
import { useToast } from '../context/ToastContext'
import type { Workflow } from '../types'
import { Badge, Empty, KV, PageHeader, Panel } from '../components/ui'
import SimulatorPanel from '../components/SimulatorPanel'
import WorkflowCanvas from '../components/WorkflowCanvas'
import { LogView, RecoveryList, StepTable } from '../components/Journal'
import { RaidTimeline, LootStrip } from '../components/RaidTimeline'
import { timeOf } from '../utils/format'

export default function LiveMonitor() {
  const { live, isActive, refresh } = useLive()
  const toast = useToast()
  const [workflows, setWorkflows] = useState<Workflow[]>([])
  const [wfId, setWfId] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api.workflows().then(list => { setWorkflows(list); setWfId((list.find(w => w.is_sample) ?? list[0])?.id ?? null) }).catch(() => {})
  }, [])

  const act = async (fn: () => Promise<{ message: string; decision?: string | null; reason?: string | null }>) => {
    setBusy(true)
    try {
      const r = await fn()
      toast(r.decision ? `${r.message} → ${r.decision}: ${r.reason}` : r.message, r.decision === 'PAUSE' ? 'warn' : 'success')
      await refresh()
    } catch (e) { toast(errorMessage(e), 'error') } finally { setBusy(false) }
  }

  const ex = live?.execution
  const id = ex?.id ?? ''
  const status = ex?.status
  const counts = live?.step_counts ?? {}
  const done = (counts.VERIFIED ?? 0)
  const pending = (counts.PENDING ?? 0) + (counts.STARTED ?? 0) + (counts.COMPLETED ?? 0)
  const failed = (counts.FAILED ?? 0) + (counts.UNKNOWN ?? 0)

  return (
    <div>
      <PageHeader title="Live Run" subtitle="Updates arrive over a WebSocket after every proof-carrying step. Inject failures while it runs and watch RaidOS reconcile."
        actions={<>
          {!isActive && (
            <>
              <select className="input !w-60" value={wfId ?? ''} onChange={e => setWfId(Number(e.target.value))}>
                {workflows.map(w => <option key={w.id} value={w.id}>{w.name} (v{w.version_number})</option>)}
              </select>
              <button className="btn-primary" disabled={busy || !wfId} onClick={() => act(() => api.start(wfId!, true))}><Play size={14} /> Start</button>
            </>
          )}
          {isActive && <>
            <button className="btn-ghost" disabled={busy || status !== 'RUNNING'} onClick={() => act(() => api.pause(id))}><PauseCircle size={14} /> Pause</button>
            <button className="btn-success" disabled={busy || status !== 'PAUSED'} onClick={() => act(() => api.resume(id))}><PlayCircle size={14} /> Resume</button>
            <button className="btn-danger" disabled={busy} onClick={() => act(() => api.stop(id))}><Square size={14} /> Stop</button>
            <span className="mx-1 h-6 w-px bg-ink-600" />
            <button className="btn-warn" disabled={busy || !live?.simulator.network_up} onClick={() => act(() => api.chaosInjectLive('network_disconnect', id).then(r => ({ message: r.message })))}><WifiOff size={14} /> Inject Network Failure</button>
            <button className="btn-warn" disabled={busy || status !== 'RUNNING'} onClick={() => act(() => api.chaosInjectLive('backend_restart', id).then(r => ({ message: r.message })))}><RotateCcw size={14} /> Restart Backend Simulation</button>
          </>}
        </>} />

      {!live ? <Empty>No execution yet. Pick a workflow and press <b>Start</b>.</Empty> : (
        <>
          {/* attention banners */}
          {status === 'WAITING_RECONNECT' && live.session && (
            <Banner tone="red" icon={<WifiOff size={16} />} text="Connection lost. RaidOS stopped issuing actions and persisted the journal. Waiting for reconnection.">
              <Link className="btn-ghost" to="/sessions">Open Session Continuity</Link>
              <button className="btn-success" onClick={() => act(() => api.reconnect(live.session!.session_id))}><PlugZap size={14} /> Reconnect now</button>
            </Banner>
          )}
          {status === 'PAUSED' && ex?.pause_reason && (
            <Banner tone="orange" icon={<ShieldAlert size={16} />} text={ex.pause_reason}>
              {ex.pending_confirmation && <button className="btn-warn" onClick={() => act(() => api.confirm(id))}>Confirm simulated purchase</button>}
              {ex.manual_verification_required && <Link className="btn-ghost" to="/sessions">Verify session manually</Link>}
            </Banner>
          )}

          <LootStrip live={live} />

          {/* Mockup layout: emulator screen + "Right now" on the left, raid timeline on the right */}
          <div className="mt-4 grid gap-4 xl:grid-cols-2">
            <div className="dotted-canvas flex flex-col gap-4 rounded-lg border border-ink-700 p-4">
              <SimulatorPanel sim={live.simulator} onChange={refresh} />
              <div className="panel flex flex-col gap-3 p-4">
                <div className="flex items-center justify-between">
                  <span className="label">Right now</span>
                  <span className="font-mono text-[11px] text-emerald-300">journal saved {timeOf(ex!.updated_at)}</span>
                </div>
                <ol className="flex flex-col gap-1.5 font-mono text-[12px]">
                  {live.logs.slice(-3).map(l => (
                    <li key={l.id} className="flex gap-3"><span className="w-16 shrink-0 text-slate-500">{timeOf(l.created_at)}</span><span className="text-slate-200">{l.message}</span></li>
                  ))}
                  <li className="flex gap-3 text-slate-500"><span className="w-16 shrink-0">next</span><span>{live.current_node ? `${live.current_node.label} · prove, then commit` : 'workflow finished'}</span></li>
                </ol>
                <div className="flex flex-wrap gap-x-5 gap-y-1 border-t border-ink-700 pt-2 text-[12px] text-slate-500">
                  <span>Verified <b className="font-mono text-emerald-300">{done}</b></span>
                  <span>In flight <b className="font-mono text-sky-300">{pending}</b></span>
                  <span>Failed/unknown <b className={`font-mono ${failed ? 'text-rose-300' : 'text-slate-200'}`}>{failed}</b></span>
                  <span>Recoveries <b className="font-mono text-amber-300">{ex!.recovery_count}</b></span>
                </div>
              </div>
            </div>
            <Panel title={`Raid timeline (1 – ${ex!.total_raids})`} bodyClass="max-h-[640px] overflow-auto p-3"
              actions={<span className="font-mono text-[11px] text-slate-400">step: {live.current_node?.label ?? '—'}</span>}>
              <RaidTimeline live={live} />
            </Panel>
          </div>

          <div className="mt-4 grid gap-4 xl:grid-cols-3">
            <Panel title={<span className="flex items-center gap-2">{ex!.workflow_name} <Badge value={`pinned v${ex!.version_number}`} tone="violet" dot={false} raw /> <Badge value={status} /></span>}
              className="xl:col-span-2" bodyClass="p-3">
              <WorkflowCanvas graph={live.graph} currentKey={ex!.current_node_key} steps={live.steps} height={340} />
            </Panel>
            <div className="space-y-4">
              <Panel title="Status">
                <KV k="Execution"><span className="mono">{ex!.id}</span></KV>
                <KV k="Simulator state"><Badge value={live.simulator.display_state} /></KV>
                <KV k="Connection"><Badge value={live.session?.connection_status} /></KV>
                <KV k="Game session"><Badge value={live.session?.session_status} /></KV>
                <KV k="Battle"><span className="mono">{live.session?.raid_id ?? '—'}</span></KV>
                <KV k="Recovery status"><Badge value={live.session?.recovery_status} /></KV>
                <KV k="Last observation">{timeOf(live.session?.last_observation_at)}</KV>
              </Panel>
            </div>
          </div>

          <Panel title="Execution journal (click a row for its proof)" className="mt-4" bodyClass="max-h-[420px] overflow-auto p-2">
            <StepTable steps={live.steps} />
          </Panel>

          <div className="mt-4 grid gap-4 xl:grid-cols-2">
            <Panel title="Live execution log" bodyClass="p-2"><LogView logs={live.logs} height="h-80" /></Panel>
            <Panel title="Recovery decisions" bodyClass="max-h-[340px] overflow-auto p-3"><RecoveryList events={live.recovery_events} /></Panel>
          </div>
        </>
      )}
    </div>
  )
}

function Banner({ tone, icon, text, children }: { tone: 'red' | 'orange'; icon: React.ReactNode; text: string; children?: React.ReactNode }) {
  const cls = tone === 'red' ? 'border-rose-500/40 bg-rose-500/10 text-rose-200' : 'border-amber-500/40 bg-amber-500/10 text-amber-200'
  return (
    <div className={`mb-4 flex flex-wrap items-center gap-3 rounded-xl border px-4 py-3 text-sm ${cls}`}>
      {icon}<span className="flex-1">{text}</span>{children}
    </div>
  )
}
