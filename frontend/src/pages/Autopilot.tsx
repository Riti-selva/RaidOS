// Autopilot: schedule workflows to run by themselves + the built-in automations.
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarClock, Pause, Play, Rocket, Trash2 } from 'lucide-react'
import { api, errorMessage } from '../services/api'
import { useToast } from '../context/ToastContext'
import type { Schedule, Workflow } from '../types'
import { Badge, Empty, Panel, Progress } from '../components/ui'
import { MascotSays } from '../components/art/Mascot'
import { dateTimeOf, percent } from '../utils/format'

const AUTOMATIONS = [
  { emoji: '🔌', title: 'Auto-reconnect', text: 'When the connection returns, checks the real battle state and continues by itself.' },
  { emoji: '💾', title: 'Crash recovery', text: 'After a crash or restart, reconciles the journal with the game before doing anything.' },
  { emoji: '↪️', title: 'Plan B', text: 'A step that failed without changing anything takes its alternative path instead of stopping.' },
  { emoji: '🎚️', title: 'Adaptive loot target', text: 'During a dry spell the target drops step by step to a safe floor, instead of searching forever.' },
  { emoji: '⏳', title: 'Maintenance back-off', text: 'Server busy? Waits 1, 2, 4, 8 ticks between tries and resumes on its own.' },
  { emoji: '🎁', title: 'Pop-up dismissal', text: 'Closes surprise offers safely; never buys anything.' },
  { emoji: '🔁', title: 'Safe retry', text: 'Retries only when the game proves the action never arrived, with the same idempotency key.' },
  { emoji: '🛑', title: 'Safety limits', text: 'Raid, search, spend and retry limits, emergency stop, and a person must approve gem spending.' },
]

export default function Autopilot() {
  const toast = useToast()
  const [schedules, setSchedules] = useState<Schedule[]>([])
  const [workflows, setWorkflows] = useState<Workflow[]>([])
  const [form, setForm] = useState({ name: 'Night farming', workflow_id: 0, mode: 'every' as 'every' | 'once', interval_minutes: 10, sessions_total: 3, start_in: 0 })
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => api.schedules().then(setSchedules).catch(() => {}), [])
  useEffect(() => {
    load()
    api.workflows().then(w => { setWorkflows(w); setForm(f => ({ ...f, workflow_id: f.workflow_id || (w.find(x => x.is_sample) ?? w[0])?.id || 0 })) }).catch(() => {})
    const t = setInterval(load, 3000)
    return () => clearInterval(t)
  }, [load])

  const create = async () => {
    if (!form.name.trim()) { toast('Give the schedule a name', 'warn'); return }
    if (!form.workflow_id) { toast('Pick a workflow', 'warn'); return }
    setBusy(true)
    try {
      const start_at = form.start_in > 0 ? new Date(Date.now() + form.start_in * 60000).toISOString() : null
      await api.createSchedule({ name: form.name.trim(), workflow_id: form.workflow_id, mode: form.mode, interval_minutes: form.interval_minutes, sessions_total: form.sessions_total, start_at })
      toast(form.start_in > 0 ? `Scheduled: first session in ${form.start_in} min` : 'Scheduled: the first session starts within a few seconds')
      load()
    } catch (e) { toast(errorMessage(e), 'error') } finally { setBusy(false) }
  }

  const act = async (fn: () => Promise<unknown>, msg: string) => {
    try { await fn(); toast(msg); load() } catch (e) { toast(errorMessage(e), 'error') }
  }

  const activeCount = schedules.filter(s => s.enabled).length
  return (
    <div className="space-y-5">
      <MascotSays mood={activeCount ? 'happy' : 'sleeping'} size={74}>
        <b className="font-display text-[17px] text-slate-100">Autopilot</b><br />
        {activeCount
          ? `${activeCount} schedule${activeCount > 1 ? 's are' : ' is'} active. I'll start each session on time, one at a time, and handle failures on my own.`
          : 'Tell me what to run and when. I start sessions by myself and never run two at once in the same village.'}
      </MascotSays>

      <div className="grid gap-4 xl:grid-cols-5">
        <Panel title="New schedule" icon={<CalendarClock size={15} />} className="xl:col-span-2">
          <div className="space-y-3">
            <div>
              <div className="label mb-1.5">Name</div>
              <input className="input" value={form.name} maxLength={120} onChange={e => setForm({ ...form, name: e.target.value })} />
            </div>
            <div>
              <div className="label mb-1.5">Workflow</div>
              <select className="input" value={form.workflow_id} onChange={e => setForm({ ...form, workflow_id: Number(e.target.value) })}>
                {workflows.map(w => <option key={w.id} value={w.id}>{w.name} (v{w.version_number})</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {(['every', 'once'] as const).map(m => (
                <button key={m} onClick={() => setForm({ ...form, mode: m })}
                  className={`rounded-xl border-2 px-3 py-2 text-left text-[13px] transition ${form.mode === m ? 'border-clay bg-indigo-900 text-indigo-300' : 'border-ink-700 bg-ink-900 text-slate-300'}`}>
                  <div className="text-[18px]">{m === 'every' ? '🔁' : '1️⃣'}</div>
                  <b>{m === 'every' ? 'Repeat' : 'Run once'}</b>
                  <div className="text-[11.5px] text-slate-500">{m === 'every' ? 'several sessions on a timer' : 'a single session'}</div>
                </button>
              ))}
            </div>
            {form.mode === 'every' && (
              <div className="grid grid-cols-2 gap-2">
                <div><div className="label mb-1.5">Every (minutes)</div>
                  <input className="input" type="number" min={1} max={1440} value={form.interval_minutes} onChange={e => setForm({ ...form, interval_minutes: Math.max(1, Number(e.target.value) || 1) })} /></div>
                <div><div className="label mb-1.5">Sessions</div>
                  <input className="input" type="number" min={1} max={20} value={form.sessions_total} onChange={e => setForm({ ...form, sessions_total: Math.min(20, Math.max(1, Number(e.target.value) || 1)) })} /></div>
              </div>
            )}
            <div><div className="label mb-1.5">First session</div>
              <select className="input" value={form.start_in} onChange={e => setForm({ ...form, start_in: Number(e.target.value) })}>
                <option value={0}>As soon as possible</option><option value={1}>In 1 minute</option><option value={5}>In 5 minutes</option><option value={30}>In 30 minutes</option><option value={60}>In 1 hour</option>
              </select>
            </div>
            <button className="btn-primary w-full !py-2" onClick={create} disabled={busy}><Rocket size={15} /> Schedule it</button>
            <p className="text-[11.5px] text-slate-500">If a run is still going when a session is due, Autopilot waits for it to finish first.</p>
          </div>
        </Panel>

        <Panel title="Schedules" icon={<span>🗓️</span>} className="xl:col-span-3" bodyClass="p-3">
          {schedules.length === 0 ? <Empty>No schedules yet. Create one on the left.</Empty> : (
            <ul className="space-y-2">
              {schedules.map(s => (
                <li key={s.id} className={`rounded-xl border p-3 ${s.enabled ? 'border-emerald-400/40 bg-emerald-900' : 'border-ink-700 bg-ink-900'}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[20px]">{s.enabled ? '🤖' : '💤'}</span>
                    <span className="font-semibold text-slate-100">{s.name}</span>
                    <Badge value={s.enabled ? 'ACTIVE' : 'OFF'} tone={s.enabled ? 'green' : 'gray'} />
                    <span className="text-[12px] text-slate-500">{s.workflow_name} · {s.mode === 'every' ? `every ${s.interval_minutes} min` : 'once'}</span>
                    <div className="ml-auto flex gap-1.5">
                      <button className="btn-ghost !px-2 !py-1" title="Start a session now" onClick={() => act(() => api.runScheduleNow(s.id), 'Session queued to start now')}><Play size={13} /> Run now</button>
                      <button className="btn-ghost !px-2 !py-1" title={s.enabled ? 'Pause schedule' : 'Resume schedule'} onClick={() => act(() => api.toggleSchedule(s.id), s.enabled ? 'Schedule paused' : 'Schedule resumed')}>{s.enabled ? <Pause size={13} /> : <Play size={13} />}</button>
                      <button className="btn-danger !px-2 !py-1" title="Delete" onClick={() => act(() => api.deleteSchedule(s.id), 'Schedule deleted')}><Trash2 size={13} /></button>
                    </div>
                  </div>
                  <div className="mt-2 flex items-center gap-3">
                    <span className="font-mono text-[12px] text-slate-300">{s.sessions_done}/{s.sessions_total} sessions</span>
                    <div className="flex-1"><Progress value={percent(s.sessions_done, s.sessions_total)} tone="bg-clay" /></div>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5 text-[11.5px] text-slate-500">
                    <span>Next: <b className="text-slate-300">{s.next_run_at ? dateTimeOf(s.next_run_at) : '—'}</b></span>
                    <span>Last: <b className="text-slate-300">{dateTimeOf(s.last_run_at)}</b></span>
                    {s.last_execution_id && <Link to={`/history?run=${s.last_execution_id}`} className="font-medium text-indigo-300 hover:underline">last report →</Link>}
                    {s.last_note && <span className="italic">{s.last_note}</span>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <Panel title="Built-in automations (always on)" icon={<span>⚙️</span>}>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {AUTOMATIONS.map(a => (
            <div key={a.title} className="card-lift rounded-xl border border-ink-700 bg-ink-950 p-3">
              <div className="flex items-center gap-2"><span className="text-[24px]">{a.emoji}</span><b className="text-[14px] text-slate-100">{a.title}</b></div>
              <p className="mt-1 text-[12.5px] leading-snug text-slate-400">{a.text}</p>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  )
}
