// Shield: health of RaidOS ITSELF and the alternative move for each part if it fails.
import { useCallback, useEffect, useState } from 'react'
import { Database, HardDriveDownload, ShieldCheck } from 'lucide-react'
import { api, errorMessage } from '../services/api'
import { useLive } from '../context/LiveContext'
import { usePrefs } from '../context/PrefsContext'
import { useToast } from '../context/ToastContext'
import type { SystemHealth } from '../types'
import { Badge, Empty, Panel } from '../components/ui'
import { MascotSays } from '../components/art/Mascot'
import { timeOf } from '../utils/format'
import { sfx } from '../utils/sfx'

const STATUS = {
  ok: { label: 'Protected', ring: 'border-emerald-400', bg: 'bg-emerald-900', text: 'text-emerald-300', dot: 'bg-emerald-400' },
  degraded: { label: 'Degraded', ring: 'border-amber-400', bg: 'bg-amber-900', text: 'text-amber-300', dot: 'bg-amber-400' },
  down: { label: 'Failsafe active', ring: 'border-rose-400', bg: 'bg-rose-900', text: 'text-rose-300', dot: 'bg-rose-400' },
}

function BigShield({ status }: { status: 'ok' | 'degraded' | 'down' }) {
  const fill = status === 'ok' ? '#2FB84F' : status === 'degraded' ? '#FFC21A' : '#FF4D61'
  return (
    <svg viewBox="0 0 120 140" className="h-36 w-32 drop-shadow-[0_8px_0_rgba(27,37,71,.18)]" aria-hidden>
      <path d="M60 6 L108 24 V66 C108 100 84 124 60 134 C36 124 12 100 12 66 V24 Z" fill={fill} stroke="#000" strokeWidth="6" strokeLinejoin="round" />
      <path d="M60 18 L96 32 V66 C96 92 78 111 60 120 Z" fill="#FFFFFF" opacity=".25" />
      {status === 'ok'
        ? <path d="M38 70 L54 86 L84 52" fill="none" stroke="#FFFFFF" strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" />
        : <g fill="#FFFFFF"><rect x="53" y="40" width="14" height="42" rx="6" /><circle cx="60" cy="98" r="8" /></g>}
      <circle cx="60" cy="70" r="54" fill="none" stroke={fill} strokeWidth="3" opacity=".5" className="pulse-ring" />
    </svg>
  )
}

export default function Shield() {
  const [health, setHealth] = useState<SystemHealth | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const { isActive, live } = useLive()
  const { show_drills } = usePrefs()
  const toast = useToast()

  const load = useCallback(() => api.health().then(h => { setHealth(h); setError('') }).catch(e => setError(errorMessage(e))), [])
  useEffect(() => { load(); const t = setInterval(load, 2500); return () => clearInterval(t) }, [load])

  const act = async (fn: () => Promise<{ message?: string; ok?: boolean; file?: string; result?: string; detail?: string }>, label: string) => {
    setBusy(true)
    try {
      const r = await fn()
      toast(r.message ?? (r.ok === false ? `${label}: ${r.detail ?? r.result}` : `${label}: ${r.file ?? r.result ?? 'done'}`), r.ok === false ? 'warn' : 'success')
      load()
    } catch (e) { toast(errorMessage(e), 'error'); sfx.error() } finally { setBusy(false) }
  }

  const overall = health?.overall ?? 'ok'
  const st = STATUS[overall]
  return (
    <div className="space-y-5">
      <section className={`panel relative flex flex-wrap items-center gap-6 overflow-hidden border-4 p-6 ${st.ring}`}>
        <BigShield status={overall} />
        <div className="min-w-[260px] flex-1">
          <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-black uppercase ${st.bg} ${st.text}`}>
            <span className={`h-2 w-2 animate-pulse rounded-full ${st.dot}`} />{st.label}
          </span>
          <h1 className="mt-2 font-display text-[34px] leading-tight text-slate-100">
            {overall === 'ok' ? 'Every part of RaidOS is protected' : overall === 'degraded' ? 'Something needs attention' : 'A failsafe has taken over'}
          </h1>
          <p className="mt-1 max-w-2xl text-[14px] font-semibold text-slate-400">
            RaidOS doesn't only recover the game, it also protects itself. If any of its own parts fails, that part has
            an alternative move ready, and the golden rule still holds: <b className="text-slate-200">no journal, no action</b>.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button className="btn-primary" disabled={busy} onClick={() => act(api.backupNow, 'Backup')}><HardDriveDownload size={15} /> Back up journal now</button>
            <button className="btn-ghost" disabled={busy} onClick={() => act(api.integrityCheck, 'Integrity check')}><Database size={15} /> Check journal integrity</button>
          </div>
        </div>
      </section>

      {error && <div className="rounded-sm border-2 border-rose-400 bg-rose-900 px-4 py-3 font-bold text-rose-300">Can't reach the backend: {error}. Your runs are safe in the journal and will be reconciled when it is back.</div>}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {(health?.components ?? []).map(c => {
          const s = STATUS[c.status]
          return (
            <article key={c.key} className={`panel card-lift hover-wiggle flex flex-col border-[3px] p-4 ${s.ring}`}>
              <div className="flex items-center gap-3">
                <span className={`wiggle-target grid h-12 w-12 place-items-center rounded-sm border-2 border-b-4 text-[26px] ${s.bg} ${s.ring}`}>{c.emoji}</span>
                <div className="min-w-0 flex-1">
                  <div className="font-display text-[18px] leading-tight text-slate-100">{c.name}</div>
                  <span className={`text-[11px] font-black uppercase ${s.text}`}>● {s.label}</span>
                </div>
              </div>
              <p className="mt-2 text-[13px] font-semibold text-slate-300">{c.detail}</p>
              <div className="mt-3 flex-1 rounded-sm border-2 border-dashed border-ink-600 bg-ink-850 p-3">
                <div className="text-[11px] font-black uppercase tracking-wider text-indigo-300">If this fails → alternative move</div>
                <p className="mt-1 text-[12.5px] font-semibold leading-snug text-slate-300">{c.fallback}</p>
              </div>
              {Object.keys(c.metrics).length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {Object.entries(c.metrics).map(([k, v]) => (
                    <span key={k} className="rounded-full bg-ink-800 px-2 py-0.5 font-mono text-[11px] text-slate-400">{k.replace(/_/g, ' ')}: {String(v)}</span>
                  ))}
                </div>
              )}
            </article>
          )
        })}
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        {show_drills && (
          <Panel title="🧯 Failsafe drills" className="xl:col-span-1">
            <p className="mb-3 text-[12.5px] font-semibold text-slate-400">Break a part of RaidOS on purpose and watch its failsafe take over. Start a run first to see the effect live.</p>
            <div className="grid gap-2">
              {health?.faults.db_down
                ? <button className="btn-success" disabled={busy} onClick={() => act(() => api.systemFault('db_restore'), 'Database')}>🗄️ Bring the database back</button>
                : <button className="btn-danger" disabled={busy} onClick={() => { sfx.alarm(); act(() => api.systemFault('db_outage'), 'Database') }}>🗄️ Database outage → safe mode</button>}
              <button className="btn-danger" disabled={busy || !isActive} onClick={() => { sfx.alarm(); act(() => api.simulatorEvent('crash_app'), 'Game app') }}>📵 Game app crash → restart & verify</button>
              <button className="btn-warn" disabled={busy || !isActive} onClick={() => act(() => api.simulatorEvent('freeze_app'), 'Game app')}>🥶 Game app freeze → force-close & restart</button>
              <button className="btn-warn" disabled={busy || !isActive} onClick={() => act(() => api.systemFault('freeze_worker'), 'Worker')}>🥶 Freeze the worker → watchdog</button>
              <button className="btn-warn" disabled={busy || !isActive} onClick={() => act(() => api.systemFault('kill_worker'), 'Worker')}>💀 Kill the worker → watchdog</button>
              <button className="btn-ghost" disabled={busy || !isActive} onClick={() => act(() => api.chaosInjectLive('backend_restart', live!.execution.id), 'Backend')}>🔄 Crash & restart the backend</button>
            </div>
          </Panel>
        )}
        <Panel title="📋 Failsafe log" className={show_drills ? 'xl:col-span-1' : 'xl:col-span-2'} bodyClass="max-h-[340px] overflow-auto p-3">
          {!health?.events.length ? <Empty>No failsafe events yet. All quiet.</Empty> : (
            <ul className="space-y-2">
              {health.events.map((e, i) => (
                <li key={i} className="flex gap-2 text-[12.5px]">
                  <span className="shrink-0 font-mono text-[11px] text-slate-500">{timeOf(e.ts)}</span>
                  <Badge value={e.component} tone={e.level === 'error' ? 'red' : e.level === 'warn' ? 'orange' : e.level === 'success' ? 'green' : 'sky'} dot={false} />
                  <span className="font-semibold text-slate-300">{e.message}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="💾 Journal backups" bodyClass="p-3">
          {!health?.backups.length ? <Empty>No backups yet. One is made at startup and every 5 minutes.</Empty> : (
            <ul className="space-y-1.5">
              {health.backups.map(b => (
                <li key={b.file} className="flex items-center justify-between rounded-sm border-2 border-ink-700 bg-ink-850 px-3 py-1.5 text-[12.5px]">
                  <span className="font-mono text-slate-300">{b.file}</span>
                  <span className="text-slate-500">{b.size_kb} KB · {timeOf(b.created)}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-3"><MascotSays mood="happy" size={52}>Backups use SQLite's online backup, so they're safe to take while a run is going.</MascotSays></div>
        </Panel>
      </div>
      <p className="flex items-center gap-1.5 text-[12px] font-bold text-slate-500"><ShieldCheck size={14} /> Status refreshes every few seconds.</p>
    </div>
  )
}
