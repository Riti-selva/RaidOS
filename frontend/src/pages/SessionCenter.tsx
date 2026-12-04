// PAGE 4 - Session Continuity Center: network loss & reconnection.
import { useState } from 'react'
import { CheckCircle2, HelpCircle, PlugZap, Radio, RadioTower, Swords, Trophy, WifiOff, XCircle } from 'lucide-react'
import { api, errorMessage } from '../services/api'
import { useLive } from '../context/LiveContext'
import { useToast } from '../context/ToastContext'
import type { ChaosTest } from '../types'
import { Badge, Empty, KV, PageHeader, Panel } from '../components/ui'
import { RecoveryList } from '../components/Journal'
import SimulatorPanel from '../components/SimulatorPanel'
import { timeOf } from '../utils/format'

const SCENARIOS = [
  { type: 'session_active', title: 'Case 1 · Same battle still active', icon: Swords, expect: 'RESUME', text: 'Disconnect during the raid-2 battle. On reconnect the simulator confirms the SAME battle is still running. RaidOS reattaches and finishes it - no redeploy.' },
  { type: 'session_ended', title: 'Case 2 · Battle ended while offline', icon: Trophy, expect: 'COMPLETE', text: 'The battle finishes while RaidOS is offline. It cannot be resumed, so RaidOS records the verified result and continues from Record Result.' },
  { type: 'session_unknown', title: 'Case 3 · Session status unknown', icon: HelpCircle, expect: 'PAUSE', text: 'The simulator cannot confirm what happened. RaidOS pauses for manual verification and never starts another raid blindly.' },
]

export default function SessionCenter() {
  const { live, isActive, refresh } = useLive()
  const toast = useToast()
  const [results, setResults] = useState<Record<string, ChaosTest>>({})
  const [running, setRunning] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const s = live?.session
  const ex = live?.execution
  const offline = live ? !live.simulator.network_up : false

  const act = async (fn: () => Promise<{ message: string; decision?: string | null; reason?: string | null }>) => {
    setBusy(true)
    try {
      const r = await fn()
      toast(r.decision ? `${r.message}: ${r.decision} - ${r.reason}` : r.message, r.decision === 'PAUSE' ? 'warn' : 'success')
      await refresh()
    } catch (e) { toast(errorMessage(e), 'error') } finally { setBusy(false) }
  }

  const runScenario = async (type: string) => {
    setRunning(type)
    try {
      const t = await api.chaosReplay(type)
      setResults(r => ({ ...r, [type]: t }))
    } catch (e) { toast(errorMessage(e), 'error') } finally { setRunning(null) }
  }

  const sessionEvents = (live?.recovery_events ?? []).filter(e => e.scope === 'GAME_SESSION')
  const workflowEvents = (live?.recovery_events ?? []).filter(e => e.scope === 'WORKFLOW')

  return (
    <div>
      <PageHeader title="Recovery · Session Continuity"
        subtitle="When the internet drops, RaidOS stops issuing actions, persists the journal, waits, then inspects the simulator's ACTUAL session before deciding what to do." />

      <div className="grid gap-4 xl:grid-cols-3">
        <Panel title="Current session" icon={<RadioTower size={15} />}>
          {!s ? <Empty>Start a workflow to create a session</Empty> : <>
            <KV k="Session ID"><span className="mono">{s.session_id}</span></KV>
            <KV k="Raid (battle) ID"><span className="mono">{s.raid_id ?? '—'}</span></KV>
            <KV k="Execution"><span className="mono">{ex?.id}</span></KV>
            <KV k="Last confirmed state"><Badge value={s.last_confirmed_state} /></KV>
            <KV k="Connection status"><Badge value={s.connection_status} /></KV>
            <KV k="Session status"><Badge value={s.session_status} /></KV>
            <KV k="Last observation">{timeOf(s.last_observation_at)}</KV>
            <KV k="Recovery status"><Badge value={s.recovery_status} /></KV>
            <KV k="Recovery decision"><Badge value={s.recovery_decision ?? 'NONE'} /></KV>
          </>}
        </Panel>

        <Panel title="Live network drill" icon={<Radio size={15} />}>
          {!isActive || !s ? <Empty>Start a workflow on the Live Monitor, then come back here.</Empty> : (
            <div className="space-y-4 text-[13px]">
              <Step n={1} title="Pull the network cable" done={offline}>
                <button className="btn-danger" disabled={busy || offline} onClick={() => act(() => api.disconnect(s.session_id))}><WifiOff size={14} /> Disconnect internet</button>
              </Step>
              <Step n={2} title="What does the game server know?" done={false}>
                <div className="flex flex-wrap gap-1.5">
                  <button className="btn-ghost" disabled={busy} onClick={() => act(() => api.setSessionStatus(s.session_id, 'ACTIVE'))}>Battle still ACTIVE</button>
                  <button className="btn-ghost" disabled={busy} onClick={() => act(() => api.setSessionStatus(s.session_id, 'ENDED'))}>Battle ENDED</button>
                  <button className="btn-ghost" disabled={busy} onClick={() => act(() => api.setSessionStatus(s.session_id, 'UNKNOWN'))}>UNKNOWN</button>
                </div>
                <p className="mt-1.5 text-[11.5px] text-slate-500">Default is ACTIVE. ENDED only changes a battle that is currently running.</p>
              </Step>
              <Step n={3} title="Reconnect & reconcile" done={false}>
                <button className="btn-success" disabled={busy} onClick={() => act(() => api.reconnect(s.session_id))}><PlugZap size={14} /> Reconnect</button>
              </Step>
              {ex?.manual_verification_required && (
                <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3">
                  <div className="font-medium text-amber-200">Manual verification required</div>
                  <p className="mt-1 text-[12px] text-amber-200/80">{ex.pause_reason}</p>
                  <p className="mt-2 text-[12px] text-slate-300">Check the simulator, then tell RaidOS what you saw:</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <button className="btn-ghost" disabled={busy} onClick={() => act(async () => { await api.setSessionStatus(s.session_id, 'ACTIVE'); return api.reconnect(s.session_id) })}>I verified: battle is active</button>
                    <button className="btn-ghost" disabled={busy} onClick={() => act(async () => { await api.setSessionStatus(s.session_id, 'ENDED'); return api.reconnect(s.session_id) })}>I verified: battle ended</button>
                  </div>
                </div>
              )}
            </div>
          )}
        </Panel>

        <SimulatorPanel sim={live?.simulator} controls={false} />
      </div>

      <h2 className="mb-3 mt-7 text-sm font-semibold text-slate-200">Deterministic test scenarios</h2>
      <div className="grid gap-4 lg:grid-cols-3">
        {SCENARIOS.map(sc => {
          const r = results[sc.type]
          const Icon = sc.icon
          const reconnectEvent = r?.report.reconciliation.find(e => e.trigger === 'reconnect' && e.scope === 'GAME_SESSION')
          return (
            <Panel key={sc.type} title={sc.title} icon={<Icon size={15} />}
              actions={<button className="btn-primary" disabled={running !== null} onClick={() => runScenario(sc.type)}>{running === sc.type ? 'Running…' : 'Run scenario'}</button>}>
              <p className="text-[12.5px] leading-relaxed text-slate-400">{sc.text}</p>
              <div className="mt-2 text-[12px] text-slate-500">Expected decision: <Badge value={sc.expect} /></div>
              {r && (
                <div className="mt-3 space-y-2 rounded-lg border border-ink-700 bg-ink-850/60 p-3 text-[12.5px]">
                  <div className="flex items-center gap-2">
                    {r.passed ? <CheckCircle2 size={16} className="text-emerald-400" /> : <XCircle size={16} className="text-rose-400" />}
                    <span className={r.passed ? 'text-emerald-300' : 'text-rose-300'}>{r.passed ? 'Correct decision' : 'Unexpected result'}</span>
                    <span className="ml-auto"><Badge value={r.report.recovery_decision} /></span>
                  </div>
                  {reconnectEvent && <p className="text-slate-300">{reconnectEvent.reason}</p>}
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-500">
                    <span>Deployments <b className="text-slate-300">{r.report.deploy_count}</b></span>
                    <span>Raids done <b className="text-slate-300">{r.report.raids_completed}</b></span>
                    <span>Action repeated <b className={r.report.action_repeated ? 'text-rose-300' : 'text-emerald-300'}>{r.report.action_repeated ? 'YES' : 'no'}</b></span>
                    <span>Final <b className="text-slate-300">{r.report.final_status}</b></span>
                  </div>
                  <ul className="list-disc space-y-0.5 pl-4 text-slate-400">{r.report.notes.map(n => <li key={n}>{n}</li>)}</ul>
                </div>
              )}
            </Panel>
          )
        })}
      </div>

      <div className="mt-7 grid gap-4 xl:grid-cols-2">
        <Panel title="Game-session recovery history" bodyClass="max-h-[380px] overflow-auto p-3"
          actions={<span className="text-[11px] text-slate-500">What happened to the battle?</span>}>
          <RecoveryList events={sessionEvents} empty="No disconnects in the current execution" />
        </Panel>
        <Panel title="Workflow recovery history" bodyClass="max-h-[380px] overflow-auto p-3"
          actions={<span className="text-[11px] text-slate-500">Which journal step is safe to continue?</span>}>
          <RecoveryList events={workflowEvents} empty="No workflow reconciliations yet" />
        </Panel>
      </div>
    </div>
  )
}

function Step({ n, title, done, children }: { n: number; title: string; done: boolean; children: React.ReactNode }) {
  return (
    <div className="flex gap-3">
      <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-semibold ${done ? 'bg-emerald-500/20 text-emerald-300' : 'bg-ink-700 text-slate-300'}`}>{n}</span>
      <div className="flex-1">
        <div className="mb-1.5 font-medium text-slate-200">{title}</div>
        {children}
      </div>
    </div>
  )
}
