// Live Arena (WebSocket driven): Raidy narrating, illustrated game screen, raid timeline, journal.
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  PauseCircle, Play, PlayCircle, PlugZap, RotateCcw, ShieldAlert, Square, Swords, WifiOff,
} from 'lucide-react'
import { api, errorMessage } from '../services/api'
import { useLive } from '../context/LiveContext'
import { useToast } from '../context/ToastContext'
import { usePrefs } from '../context/PrefsContext'
import type { Workflow } from '../types'
import { Badge, DemoBar, Empty, KV, PageHeader, Panel } from '../components/ui'
import SimulatorPanel from '../components/SimulatorPanel'
import WorkflowCanvas from '../components/WorkflowCanvas'
import { LogView, RecoveryList, StepTable } from '../components/Journal'
import { RaidTimeline, LootStrip } from '../components/RaidTimeline'
import DecisionExplainer from '../components/DecisionExplainer'
import Narrator from '../components/art/Narrator'
import { LiveChanges, YourCall } from '../components/OperatorPanel'
import { timeOf } from '../utils/format'

export default function LiveMonitor() {
  const { live, isActive, refresh } = useLive()
  const { show_drills } = usePrefs()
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

  // "Disconnect at next battle": fire the network failure the moment a battle starts,
  // so the main demo (disconnect mid-battle) lands at the right time every time.
  const [armed, setArmed] = useState(false)
  // Shake the arena the moment the connection drops.
  const [shakeKey, setShakeKey] = useState(0)
  const prevStatus = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (status === 'WAITING_RECONNECT' && prevStatus.current && prevStatus.current !== 'WAITING_RECONNECT') setShakeKey(Date.now())
    prevStatus.current = status
  }, [status])
  // Show the decision animation for 45 s after any recovery decision (not plain disconnects).
  const latestEvent = live?.recovery_events.find(e => e.trigger !== 'network_disconnect')
  const recent = latestEvent && latestEvent.created_at && Date.now() - new Date(latestEvent.created_at).getTime() < 45000 ? latestEvent : undefined
  const simState = live?.simulator.state
  useEffect(() => {
    if (!armed || simState !== 'BATTLE_ACTIVE' || !id) return
    setArmed(false)
    api.chaosInjectLive('network_disconnect', id)
      .then(() => { toast(`Connection cut during ${live?.simulator.battle_id ?? 'the battle'}. Open Recovery to reconnect.`, 'warn'); refresh() })
      .catch(e => toast(errorMessage(e), 'error'))
  }, [armed, simState, id, live?.simulator.battle_id, refresh, toast])
  useEffect(() => { if (status !== 'RUNNING') setArmed(false) }, [status])
  const counts = live?.step_counts ?? {}
  const done = (counts.VERIFIED ?? 0)
  const pending = (counts.PENDING ?? 0) + (counts.STARTED ?? 0) + (counts.COMPLETED ?? 0)
  const failed = (counts.FAILED ?? 0) + (counts.UNKNOWN ?? 0)

  return (
    <div>
      <PageHeader title="⚔️ Live Arena" subtitle="Every step is written down, performed, then proven. Updates arrive live after each step."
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
          </>}
        </>} />

      {!live ? <Empty>No run yet. Pick a workflow and press <b>Start</b>, or use <b>Quick Start</b> on the Overview.</Empty> : (
        <>
          {/* Drills: failures are caused on purpose so you can watch recovery.
              In a real deployment they happen by themselves and recovery is automatic. */}
          <div className="panel mb-4 px-4 pt-3"><Narrator live={live} size={70} /></div>

          {isActive && show_drills && (
            <DemoBar note="Drills cause failures on purpose so you can watch RaidOS recover. Real failures are handled the same way, automatically.">
              <button className={armed ? 'btn-primary' : 'btn-warn'} disabled={busy || !live.simulator.network_up || status !== 'RUNNING'}
                onClick={() => setArmed(a => !a)} title="Cuts the connection while a battle is running (now, or as soon as the next one starts)">
                <Swords size={14} /> {armed ? 'Armed: waiting for a battle… (click to cancel)' : 'Disconnect during a battle'}
              </button>
              <button className="btn-warn" disabled={busy || !live.simulator.network_up} onClick={() => act(() => api.chaosInjectLive('network_disconnect', id).then(r => ({ message: r.message })))}><WifiOff size={14} /> Disconnect now</button>
              <button className="btn-warn" disabled={busy || status !== 'RUNNING'} onClick={() => act(() => api.chaosInjectLive('backend_restart', id).then(r => ({ message: r.message })))}><RotateCcw size={14} /> Crash &amp; restart backend</button>
            </DemoBar>
          )}

          {/* attention banners */}
          {status === 'WAITING_RECONNECT' && live.session && (
            <Banner tone="red" icon={<WifiOff size={16} />} text={`Connection lost${live.session.raid_id && live.session.session_status === 'ACTIVE' ? ` during battle ${live.session.raid_id}` : ''}. RaidOS stopped issuing actions and saved the journal. It reconnects automatically when the network returns.`}>
              <Link className="btn-ghost" to="/sessions">Open Recovery</Link>
              <button className="btn-success" onClick={() => act(() => api.reconnect(live.session!.session_id))}><PlugZap size={14} /> Reconnect now</button>
            </Banner>
          )}
          {status === 'PAUSED' && ex?.pause_reason && (
            <Banner tone="orange" icon={<ShieldAlert size={16} />} text={ex.pause_reason}>
              {ex.pending_confirmation && <button className="btn-warn" onClick={() => act(() => api.confirm(id))}>Confirm simulated purchase</button>}
              {ex.manual_verification_required && <Link className="btn-ghost" to="/sessions">Verify on Recovery page</Link>}
            </Banner>
          )}

          <YourCall live={live} onDone={refresh} />

          {recent && (
            <Panel title="RaidOS just recovered" icon={<ShieldAlert size={15} />} className="mb-4"
              actions={<Link to="/sessions" className="text-[12px] font-medium text-indigo-300 hover:underline">Details on Recovery →</Link>}>
              <DecisionExplainer key={recent.id} event={recent} compact />
            </Panel>
          )}
          <LootStrip live={live} />

          {/* Mockup layout: emulator screen + "Right now" on the left, raid timeline on the right */}
          <div className="mt-4 grid gap-4 xl:grid-cols-2">
            <div key={shakeKey} className={`dotted-canvas flex flex-col gap-4 rounded-lg border border-ink-700 p-4 ${shakeKey ? 'shake' : ''}`}>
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
                <KV k="Game app"><Badge value={live.simulator.app ?? 'RUNNING'} tone={(live.simulator.app ?? 'RUNNING') === 'RUNNING' ? 'green' : 'red'} /></KV>
              </Panel>
              <LiveChanges live={live} onDone={refresh} />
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
    <div className={`mb-4 flex flex-wrap items-center gap-3 rounded-sm border px-4 py-3 text-sm ${cls}`}>
      {icon}<span className="flex-1">{text}</span>{children}
    </div>
  )
}

