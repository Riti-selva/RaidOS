// Recovery (Session Continuity).
// Top: what a user needs - live session status, the last recovery decision and,
// when RaidOS is unsure, a manual-verification prompt.
// Bottom: clearly labelled demo controls (network drill + the 3 deterministic cases).
import { useState } from 'react'
import { CheckCircle2, HelpCircle, PlugZap, RadioTower, ShieldAlert, ShieldCheck, Swords, Trophy, WifiOff, XCircle } from 'lucide-react'
import { api, errorMessage } from '../services/api'
import { useLive } from '../context/LiveContext'
import { useToast } from '../context/ToastContext'
import type { ChaosTest } from '../types'
import { Badge, DemoBar, Empty, KV, PageHeader, Panel } from '../components/ui'
import { RecoveryList } from '../components/Journal'
import SimulatorPanel from '../components/SimulatorPanel'
import { timeOf } from '../utils/format'

const SCENARIOS = [
  { type: 'session_active', title: 'Case 1 · Battle still active', icon: Swords, expect: 'RESUME', text: 'Connection drops during a battle. On reconnect the same battle is still running, so RaidOS rejoins it and finishes it. No second deployment.' },
  { type: 'session_ended', title: 'Case 2 · Battle ended while offline', icon: Trophy, expect: 'COMPLETE', text: 'The battle finished while RaidOS was offline. It cannot be resumed, so RaidOS records the verified result and moves on.' },
  { type: 'session_unknown', title: 'Case 3 · Status unknown', icon: HelpCircle, expect: 'PAUSE', text: 'The server cannot confirm what happened. RaidOS pauses and asks a person to check. It never starts a new raid blindly.' },
]

const DECISION_TEXT: Record<string, string> = {
  RESUME: 'State verified, safe to continue',
  COMPLETE: 'Already happened, recorded without repeating',
  RETRY: 'Proven not to have happened, sent once more',
  VERIFY: 'Collecting more evidence before acting',
  PAUSE: 'Unsure or unsafe, waiting for a person',
}

export default function SessionCenter() {
  const { live, isActive, refresh } = useLive()
  const toast = useToast()
  const [results, setResults] = useState<Record<string, ChaosTest>>({})
  const [running, setRunning] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const s = live?.session
  const ex = live?.execution
  const offline = live ? !live.simulator.network_up : false
  // After a reconnect two decisions are recorded: the game-session one (what happened
  // to the battle) and the workflow one (which step to continue). Show the battle first.
  const evs = live?.recovery_events ?? []
  const pairedWorkflow = evs[0]?.trigger === 'reconnect' && evs[0]?.scope === 'WORKFLOW' && evs[1]?.trigger === 'reconnect' ? evs[0] : undefined
  const lastDecision = pairedWorkflow ? evs[1] : evs[0]

  const act = async (fn: () => Promise<{ message: string; decision?: string | null; reason?: string | null }>) => {
    setBusy(true)
    try {
      const r = await fn()
      toast(r.decision ? `${r.message.replace(/_/g, ' ')}: ${r.decision} - ${r.reason}` : r.message, r.decision === 'PAUSE' ? 'warn' : 'success')
      await refresh()
    } catch (e) { toast(errorMessage(e), 'error') } finally { setBusy(false) }
  }

  const verify = (status: 'ACTIVE' | 'ENDED') => act(async () => {
    await api.setSessionStatus(s!.session_id, status)
    return api.reconnect(s!.session_id)
  })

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
      <PageHeader title="Recovery"
        subtitle="When the connection drops, RaidOS stops acting, saves its journal, and on reconnect checks the real battle state before deciding what to do." />

      {/* Needs a person: shown only when RaidOS paused for manual verification */}
      {ex?.manual_verification_required && s && (
        <div className="mb-4 flex flex-wrap items-center gap-4 rounded-lg border-2 border-amber-400 bg-amber-950 p-4">
          <ShieldAlert size={22} className="text-amber-300" />
          <div className="min-w-[240px] flex-1">
            <div className="font-display text-[16px] font-semibold text-slate-100">RaidOS needs you to verify the battle</div>
            <p className="mt-0.5 text-[13px] text-slate-300">{ex.pause_reason}</p>
            <p className="mt-1 text-[12px] text-slate-500">Look at the game{s.raid_id ? ` (battle ${s.raid_id})` : ''}, then tell RaidOS what you see. Nothing runs until you answer.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="btn-primary" disabled={busy} onClick={() => verify('ACTIVE')}>Battle is still running</button>
            <button className="btn-ghost" disabled={busy} onClick={() => verify('ENDED')}>Battle has ended</button>
          </div>
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-3">
        <Panel title="Current session" icon={<RadioTower size={15} />}>
          {!s ? <Empty>Start a workflow to create a session</Empty> : <>
            <KV k="Session ID"><span className="mono">{s.session_id}</span></KV>
            <KV k="Battle ID"><span className="mono">{s.raid_id ?? '—'}</span></KV>
            <KV k="Connection"><Badge value={s.connection_status} /></KV>
            <KV k="Battle status"><Badge value={s.session_status === 'NONE' ? 'NO BATTLE' : s.session_status} tone={s.session_status === 'NONE' ? 'gray' : undefined} /></KV>
            <KV k="Last confirmed screen"><Badge value={s.last_confirmed_state} /></KV>
            <KV k="Last observation">{timeOf(s.last_observation_at)}</KV>
            <KV k="Recovery status"><Badge value={s.recovery_status} /></KV>
          </>}
        </Panel>

        <Panel title="Latest recovery decision" icon={<ShieldCheck size={15} />}>
          {!lastDecision ? <Empty>No recovery needed so far. Every step was verified normally.</Empty> : (
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <span className="stamp border-clay bg-indigo-900 text-indigo-300 !text-[14px]">{lastDecision.decision}</span>
                <span className="text-[13px] text-slate-400">{DECISION_TEXT[lastDecision.decision]}</span>
              </div>
              <p className="text-[13.5px] leading-relaxed text-slate-200">{lastDecision.reason}</p>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-slate-500">
                <span>Recovered: <b className="text-slate-300">{lastDecision.scope === 'GAME_SESSION' ? 'game session' : 'workflow'}</b></span>
                <span>Trigger: <b className="font-mono text-slate-300">{lastDecision.trigger}</b></span>
                <span>Action repeated: <b className={lastDecision.action_repeated ? 'text-amber-300' : 'text-emerald-300'}>{lastDecision.action_repeated ? 'safe retry' : 'no'}</b></span>
                <span>{timeOf(lastDecision.created_at)}</span>
              </div>
              {pairedWorkflow && (
                <div className="flex items-start gap-2 border-t border-ink-700 pt-2 text-[12.5px]">
                  <Badge value={pairedWorkflow.decision} />
                  <span className="text-slate-400"><b className="text-slate-300">Then the workflow:</b> {pairedWorkflow.reason}</span>
                </div>
              )}
            </div>
          )}
        </Panel>

        <SimulatorPanel sim={live?.simulator} controls={false} />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Panel title="Game-session recovery" bodyClass="max-h-[360px] overflow-auto p-3"
          actions={<span className="text-[11px] text-slate-500">What happened to the battle?</span>}>
          <RecoveryList events={sessionEvents} empty="No disconnects in this run" />
        </Panel>
        <Panel title="Workflow recovery" bodyClass="max-h-[360px] overflow-auto p-3"
          actions={<span className="text-[11px] text-slate-500">Which step is safe to continue?</span>}>
          <RecoveryList events={workflowEvents} empty="No workflow reconciliations yet" />
        </Panel>
      </div>

      {/* ---------------- demo controls ---------------- */}
      <h2 className="mb-3 mt-8 font-display text-[18px] font-semibold text-slate-100">Try it yourself</h2>
      <DemoBar note="Everything runs on this computer, so turning off Wi-Fi changes nothing. Use these controls to cut the link to the game simulator on purpose. In a real deployment RaidOS reconnects by itself when the network returns.">
        <span className="text-[12px] font-medium text-amber-300">Network drill on the live run:</span>
        {!isActive || !s ? <span className="text-[12px] text-slate-500">start a workflow first</span> : <>
          <button className="btn-danger" disabled={busy || offline} onClick={() => act(() => api.disconnect(s.session_id))}><WifiOff size={14} /> 1 · Disconnect</button>
          <span className="text-[12px] text-slate-500">2 · Server reports:</span>
          {(['ACTIVE', 'ENDED', 'UNKNOWN'] as const).map(st => (
            <button key={st} className="btn-ghost" disabled={busy || !offline} onClick={() => act(() => api.setSessionStatus(s.session_id, st))}>{st.toLowerCase()}</button>
          ))}
          <button className="btn-success" disabled={busy || !offline} onClick={() => act(() => api.reconnect(s.session_id))}><PlugZap size={14} /> 3 · Reconnect</button>
        </>}
      </DemoBar>

      <div className="grid gap-4 lg:grid-cols-3">
        {SCENARIOS.map(sc => {
          const r = results[sc.type]
          const Icon = sc.icon
          const reconnectEvent = r?.report.reconciliation.find(e => e.trigger === 'reconnect' && e.scope === 'GAME_SESSION')
          return (
            <Panel key={sc.type} title={sc.title} icon={<Icon size={15} />}
              actions={<button className="btn-primary" disabled={running !== null} onClick={() => runScenario(sc.type)}>{running === sc.type ? 'Running…' : 'Run'}</button>}>
              <p className="text-[12.5px] leading-relaxed text-slate-400">{sc.text}</p>
              <div className="mt-2 text-[12px] text-slate-500">Expected decision: <Badge value={sc.expect} /></div>
              {r && (
                <div className="mt-3 space-y-2 rounded-lg border border-ink-700 bg-ink-800 p-3 text-[12.5px]">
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
                </div>
              )}
            </Panel>
          )
        })}
      </div>
      <p className="mt-2 text-[11.5px] text-slate-500">Each case runs on a separate, fresh simulator with a fixed seed, so it gives the same result every time and does not touch your live run.</p>
    </div>
  )
}
