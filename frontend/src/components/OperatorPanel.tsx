// Operator tools for the live run:
//   * Live changes  - edit supported parameters of THIS run while it runs (the pinned version stays as-is)
//   * Your call     - human-in-the-loop answers and Saga rollback when RaidOS paused because it can't be sure
import { useEffect, useState } from 'react'
import { api, errorMessage } from '../services/api'
import { useToast } from '../context/ToastContext'
import type { ExecutionDetail, RunParams } from '../types'
import { Panel } from './ui'
import { sfx } from '../utils/sfx'

export function LiveChanges({ live, onDone }: { live: ExecutionDetail; onDone: () => void }) {
  const ex = live.execution
  const toast = useToast()
  const [params, setParams] = useState<RunParams | null>(null)
  const [form, setForm] = useState({ loot_threshold: 800000, strategy: 'balanced', total_raids: ex.total_raids, spend_gold: 50000 })
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api.runParams(ex.id).then(p => {
      setParams(p)
      setForm(f => ({
        ...f,
        loot_threshold: Number(p.overrides.loot_threshold ?? f.loot_threshold),
        strategy: String(p.overrides.strategy ?? f.strategy),
        spend_gold: Number(p.overrides.spend_gold ?? f.spend_gold),
        total_raids: p.total_raids,
      }))
    }).catch(() => {})
  }, [ex.id])

  const apply = async () => {
    setBusy(true)
    try {
      const r = await api.setRunParams(ex.id, form)
      toast(`Applied to this run: ${r.applied.join(', ')}`)
      sfx.recover()
      setParams(await api.runParams(ex.id))
      onDone()
    } catch (e) { toast(errorMessage(e), 'error'); sfx.error() } finally { setBusy(false) }
  }

  const finished = ex.status === 'COMPLETED' || ex.status === 'STOPPED'
  return (
    <Panel title="Live changes">
      <p className="mb-3 text-[13.5px] text-slate-400">Change this run without restarting it. Workflow v{ex.version_number} stays untouched; every change is written to the journal.</p>
      <div className="grid grid-cols-2 gap-3">
        <label className="label">Loot target<input className="input mt-1" type="number" step={50000} min={0} max={5000000} value={form.loot_threshold} onChange={e => setForm({ ...form, loot_threshold: Number(e.target.value) })} /></label>
        <label className="label">Strategy
          <select className="input mt-1" value={form.strategy} onChange={e => setForm({ ...form, strategy: e.target.value })}>
            {(params?.strategies ?? ['air', 'balanced', 'funnel', 'ground']).map(s => <option key={s}>{s}</option>)}
          </select>
        </label>
        <label className="label">Total raids<input className="input mt-1" type="number" min={ex.current_raid} max={50} value={form.total_raids} onChange={e => setForm({ ...form, total_raids: Number(e.target.value) })} /></label>
        <label className="label">Gold per upgrade<input className="input mt-1" type="number" step={10000} min={0} value={form.spend_gold} onChange={e => setForm({ ...form, spend_gold: Number(e.target.value) })} /></label>
      </div>
      <button className="btn-primary mt-3 w-full" disabled={busy || finished} onClick={apply}>Apply to this run</button>
      {!!params?.history.length && (
        <ul className="arrow-list mt-3 space-y-1 text-[13px] text-slate-400">
          {params.history.slice(-3).reverse().map((h, i) => <li key={i}>raid {h.raid}: {Object.entries(h.changes).map(([k, v]) => `${k.replace(/_/g, ' ')} ${String(v)}`).join(', ')}</li>)}
        </ul>
      )}
    </Panel>
  )
}

export function YourCall({ live, onDone }: { live: ExecutionDetail; onDone: () => void }) {
  const ex = live.execution
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<string | null>(null)
  const step = [...live.steps].reverse().find(s => ['STARTED', 'COMPLETED', 'UNKNOWN', 'FAILED'].includes(s.status))

  if (ex.status !== 'PAUSED' || ex.pending_confirmation) return null

  const choose = async (choice: 'confirm_done' | 'confirm_not_done' | 'cancel' | 'rollback') => {
    setBusy(true)
    try {
      const r = await api.decide(ex.id, choice)
      const text = r.undone ? `${r.reason}${r.undone.length ? ' Undone: ' + r.undone.join('; ') : ''}${r.kept?.length ? ' Kept: ' + r.kept.join('; ') : ''}` : r.reason
      setResult(text); toast(text, choice === 'cancel' ? 'warn' : 'success'); sfx.recover(); onDone()
    } catch (e) { toast(errorMessage(e), 'error'); sfx.error() } finally { setBusy(false) }
  }

  return (
    <div className="panel mb-4 border-amber-400 p-4">
      <div className="label !text-amber-300">Your call · RaidOS paused because it can't be sure</div>
      <p className="mt-1 text-[14.5px] text-slate-100">{ex.pause_reason}</p>
      {step && <p className="mt-1 text-[13.5px] text-slate-400">Uncertain step: <b className="text-slate-200">{step.node_key}</b> ({step.action}, {step.status.toLowerCase()}). Check the game, then tell RaidOS what you see:</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {step && <button className="btn-success" disabled={busy} onClick={() => choose('confirm_done')}>It happened</button>}
        {step && <button className="btn-warn" disabled={busy} onClick={() => choose('confirm_not_done')}>It did not happen: retry once</button>}
        {!step && <button className="btn-success" disabled={busy} onClick={() => choose('confirm_done')}>I checked: continue</button>}
        <button className="btn-ghost" disabled={busy} onClick={() => choose('rollback')}>Roll back this raid</button>
        <button className="btn-danger" disabled={busy} onClick={() => choose('cancel')}>Cancel the run</button>
      </div>
      <p className="mt-2 text-[12.5px] text-slate-500">Roll back undoes what can be undone (refunds simulated gold, leaves an un-attacked base). A started battle can't be undone and is kept on record.</p>
      {result && <p className="mt-2 text-[13px] text-emerald-300">{result}</p>}
    </div>
  )
}
