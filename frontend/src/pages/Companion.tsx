// Real Game Companion: the player plays a REAL game by hand, RaidOS keeps the
// timestamped journal, times the battle and gives safe advice after failures.
import { useCallback, useEffect, useState } from 'react'
import { Flag, Play } from 'lucide-react'
import { api, errorMessage } from '../services/api'
import { useToast } from '../context/ToastContext'
import type { CompanionAdvice, CompanionSessionT } from '../types'
import { Badge, Empty, Panel, Progress } from '../components/ui'
import Mascot, { MascotSays } from '../components/art/Mascot'
import { compactNumber, percent, timeOf } from '../utils/format'
import { sfx } from '../utils/sfx'

const STEPS = [
  { kind: 'army_ready', emoji: '🛡️', label: 'Army ready' },
  { kind: 'searching', emoji: '🔍', label: 'Searching' },
  { kind: 'base_found', emoji: '🏰', label: 'Base found' },
  { kind: 'deployed', emoji: '⚔️', label: 'Troops deployed' },
  { kind: 'battle_result', emoji: '🏆', label: 'Battle result' },
  { kind: 'home', emoji: '🏘️', label: 'Back home' },
]
const DECISION_STYLE: Record<string, string> = {
  RESUME: 'border-emerald-400 bg-emerald-900 text-emerald-300',
  VERIFY: 'border-amber-400 bg-amber-900 text-amber-300',
  REROUTE: 'border-violet-400 bg-violet-900 text-violet-300',
}

export default function Companion() {
  const toast = useToast()
  const [sessions, setSessions] = useState<CompanionSessionT[]>([])
  const [current, setCurrent] = useState<CompanionSessionT | null>(null)
  const [advice, setAdvice] = useState<CompanionAdvice | null>(null)
  const [form, setForm] = useState({ game: 'Clash of Clans', raids: 5, minutes: 3 })
  const [loot, setLoot] = useState(800000)
  const [result, setResult] = useState({ stars: 2, destruction: 70, gold: 400000, elixir: 400000, dark_elixir: 2000 })
  const [busy, setBusy] = useState(false)
  const [, setTick] = useState(0)

  const load = useCallback(async () => {
    const list = await api.companionSessions().catch(() => [] as CompanionSessionT[])
    setSessions(list)
    setCurrent(c => (c ? list.find(s => s.id === c.id) ?? c : list.find(s => s.status === 'ACTIVE') ?? null))
  }, [])
  useEffect(() => { load() }, [load])
  useEffect(() => { const t = setInterval(() => setTick(x => x + 1), 1000); return () => clearInterval(t) }, [])

  const run = async <T,>(fn: () => Promise<T>, after?: (r: T) => void) => {
    setBusy(true)
    try { const r = await fn(); after?.(r) } catch (e) { toast(errorMessage(e), 'error'); sfx.error() } finally { setBusy(false) }
  }

  const start = () => run(() => api.companionStart(form.game, form.raids, form.minutes), s => { setCurrent(s); setAdvice(null); sfx.recover(); load() })
  const log = (kind: string) => {
    if (!current) return
    const data: Record<string, number> = kind === 'base_found' ? { loot } : kind === 'battle_result' ? result : {}
    run(() => api.companionEvent(current.id, kind, data), s => {
      setCurrent(s); setAdvice(null)
      if (kind === 'battle_result') sfx.coin(); else sfx.click()
    })
  }
  const trouble = (what: string) => current && run(() => api.companionTrouble(current.id, what), r => {
    setCurrent(r.session); setAdvice(r.advice); sfx.alarm(); setTimeout(() => sfx.recover(), 900)
  })
  const end = () => current && run(() => api.companionEnd(current.id), () => { setCurrent(null); setAdvice(null); load() })

  // ---------- no active session ----------
  if (!current || current.status !== 'ACTIVE') {
    return (
      <div className="space-y-5">
        <section className="panel relative flex flex-wrap items-center gap-6 overflow-hidden p-6">
          <div className="relative">
            <div className="grid h-40 w-28 place-items-center rounded-sm border-[5px] border-ink-600 bg-[#5FC24E] shadow-chunky">
              <span className="float-slow text-[46px]">🏰</span>
            </div>
            <div className="absolute -bottom-3 -right-10"><Mascot mood="happy" size={70} /></div>
          </div>
          <div className="min-w-[260px] flex-1">
            <span className="rounded-full bg-sky-900 px-3 py-1 text-[12px] font-black uppercase text-sky-300">📱 Real game companion</span>
            <h1 className="mt-2 font-display text-[34px] leading-tight text-slate-100">You play the real game. I keep the journal.</h1>
            <p className="mt-1 max-w-2xl text-[14px] font-semibold text-slate-400">
              Real games like Clash of Clans don't allow bots, so RaidOS never taps for you. Instead, log each step with one tap.
              If your Wi-Fi drops, the app closes or you're not sure what happened, I check the journal and the clock and tell
              you the safe next move, so you never attack twice by mistake.
            </p>
            <div className="mt-4 flex flex-wrap items-end gap-2">
              <label className="text-[12px] font-extrabold text-slate-500">Game<input className="input mt-1 !w-48" value={form.game} maxLength={80} onChange={e => setForm({ ...form, game: e.target.value })} /></label>
              <label className="text-[12px] font-extrabold text-slate-500">Raids planned<input className="input mt-1 !w-28" type="number" min={1} max={50} value={form.raids} onChange={e => setForm({ ...form, raids: Math.min(50, Math.max(1, Number(e.target.value) || 1)) })} /></label>
              <label className="text-[12px] font-extrabold text-slate-500">Battle length (min)<input className="input mt-1 !w-32" type="number" min={1} max={30} value={form.minutes} onChange={e => setForm({ ...form, minutes: Math.min(30, Math.max(1, Number(e.target.value) || 1)) })} /></label>
              <button className="btn-primary !py-2" disabled={busy || !form.game.trim()} onClick={start}><Play size={15} /> Start playing</button>
            </div>
          </div>
        </section>
        <Panel title="📜 Past sessions" bodyClass="p-3">
          {sessions.length === 0 ? <Empty>No companion sessions yet.</Empty> : (
            <ul className="grid gap-2 md:grid-cols-2">
              {sessions.map(s => (
                <li key={s.id} className="rounded-sm border-2 border-ink-700 bg-ink-850 p-3 text-[13px]">
                  <div className="flex items-center justify-between"><b className="text-slate-100">{s.game}</b><Badge value={s.status} /></div>
                  <div className="mt-1 font-semibold text-slate-500">{s.state.raids_done}/{s.raids_planned} raids · ⭐ {s.state.stars} · 🪙 {compactNumber(s.state.loot.gold)} · {timeOf(s.created_at)}</div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    )
  }

  // ---------- active session ----------
  const st = current.state
  const left = st.phase === 'deployed' && st.phase_at
    ? Math.max(0, Math.round(current.battle_minutes * 60 - (Date.now() - new Date(st.phase_at).getTime()) / 1000)) : null
  const total = current.battle_minutes * 60
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <MascotSays mood={advice ? (advice.decision === 'VERIFY' ? 'alert' : 'thinking') : st.phase === 'deployed' ? 'alert' : 'happy'} size={70}>
          <b className="font-display text-[19px] text-slate-100">📱 {current.game}</b> · raid {Math.min(st.raid, current.raids_planned)} of {current.raids_planned}<br />
          {advice ? advice.title : `Next: ${st.next_hint}`}
        </MascotSays>
        <button className="btn-ghost" disabled={busy} onClick={end}><Flag size={15} /> End session</button>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[['⚔️', `${st.raids_done}/${current.raids_planned}`, 'raids done'], ['⭐', st.stars, 'stars'], ['🪙', compactNumber(st.loot.gold), 'gold'], ['🧪', compactNumber(st.loot.elixir), 'elixir']].map(([e, v, l]) => (
          <div key={String(l)} className="panel px-4 py-3 text-center"><div className="text-[24px]">{e}</div><div className="font-display text-[24px] text-slate-100">{v}</div><div className="text-[11px] font-extrabold uppercase text-slate-500">{l}</div></div>
        ))}
      </div>
      <Progress value={percent(st.raids_done, current.raids_planned)} tone="bg-[#E8301F]" />

      <div className="grid gap-4 xl:grid-cols-5">
        <Panel title="🎮 Log your real raid" className="xl:col-span-3">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
            {STEPS.map(s => {
              const next = st.next_step === s.kind
              const doneNow = st.phase === s.kind
              return (
                <button key={s.kind} disabled={busy} onClick={() => log(s.kind)}
                  className={`btn flex-col !gap-0.5 !py-3 ${next ? 'pulse-ring border-[#FF6A5C] bg-[#E8301F] text-white' : doneNow ? 'border-[#16893A] bg-emerald-900 text-emerald-300' : 'border-ink-600 bg-ink-900 text-slate-200'}`}>
                  <span className="text-[26px]">{s.emoji}</span>{s.label}{next && <span className="text-[10px] uppercase opacity-90">next</span>}
                </button>
              )
            })}
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            <div className="rounded-sm border-2 border-ink-700 bg-ink-850 p-3">
              <div className="label mb-1">Base found: total loot</div>
              <input className="input" type="number" min={0} step={50000} value={loot} onChange={e => setLoot(Math.max(0, Number(e.target.value) || 0))} />
            </div>
            <div className="rounded-sm border-2 border-ink-700 bg-ink-850 p-3">
              <div className="label mb-1">Battle result</div>
              <div className="flex items-center gap-1">
                {[1, 2, 3].map(n => (
                  <button key={n} onClick={() => setResult(r => ({ ...r, stars: r.stars === n ? n - 1 : n }))} className="text-[26px] transition hover:scale-110" aria-label={`${n} stars`}>
                    {n <= result.stars ? '⭐' : '☆'}
                  </button>
                ))}
                <span className="ml-2 text-[12px] font-bold text-slate-500">{result.destruction}%</span>
              </div>
              <input type="range" min={0} max={100} value={result.destruction} onChange={e => setResult(r => ({ ...r, destruction: Number(e.target.value) }))} className="w-full accent-[#E8301F]" />
              <div className="mt-1 grid grid-cols-2 gap-2">
                <input className="input" type="number" min={0} step={10000} value={result.gold} onChange={e => setResult(r => ({ ...r, gold: Math.max(0, Number(e.target.value) || 0) }))} aria-label="gold" />
                <input className="input" type="number" min={0} step={10000} value={result.elixir} onChange={e => setResult(r => ({ ...r, elixir: Math.max(0, Number(e.target.value) || 0) }))} aria-label="elixir" />
              </div>
            </div>
          </div>
        </Panel>

        <div className="space-y-4 xl:col-span-2">
          <Panel title="⏱️ Battle timer">
            {left === null ? <p className="text-[13px] font-semibold text-slate-500">Starts when you tap “Troops deployed”.</p> : (
              <div className="flex items-center gap-4">
                <svg viewBox="0 0 100 100" className="h-28 w-28 -rotate-90">
                  <circle cx="50" cy="50" r="42" fill="none" stroke="#EEF4FF" strokeWidth="12" />
                  <circle cx="50" cy="50" r="42" fill="none" stroke={left > 30 ? '#FF8A1F' : '#FF4D61'} strokeWidth="12" strokeLinecap="round"
                    strokeDasharray={2 * Math.PI * 42} strokeDashoffset={2 * Math.PI * 42 * (1 - left / total)} style={{ transition: 'stroke-dashoffset 1s linear' }} />
                </svg>
                <div>
                  <div className="font-display text-[34px] tabular-nums text-slate-100">{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</div>
                  <div className="text-[12.5px] font-bold text-slate-500">{left > 0 ? 'battle running: troops are on the field' : 'battle should be over: record the result'}</div>
                </div>
              </div>
            )}
          </Panel>
          <Panel title="🚨 Something went wrong?">
            <div className="grid grid-cols-3 gap-2">
              <button className="btn-danger flex-col !py-2.5" disabled={busy} onClick={() => trouble('disconnected')}><span className="text-[22px]">📶</span>Wi-Fi dropped</button>
              <button className="btn-danger flex-col !py-2.5" disabled={busy} onClick={() => trouble('app_closed')}><span className="text-[22px]">📴</span>Game closed</button>
              <button className="btn-warn flex-col !py-2.5" disabled={busy} onClick={() => trouble('unsure')}><span className="text-[22px]">🤔</span>Not sure</button>
            </div>
            {advice && (
              <div className="pop-in mt-3 rounded-sm border border-ink-600 bg-ink-950 p-3">
                <div className="flex items-center gap-2">
                  <span className="text-[26px]">{advice.emoji}</span>
                  <span className={`stamp ${DECISION_STYLE[advice.decision] ?? DECISION_STYLE.VERIFY}`}>{advice.decision}</span>
                  <b className="font-display text-[16px] text-slate-100">{advice.title}</b>
                </div>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px] font-semibold text-slate-300">{advice.advice.map(a => <li key={a}>{a}</li>)}</ul>
                {advice.do_not !== 'Nothing to undo' && <div className="mt-2 rounded-sm bg-rose-900 px-3 py-1.5 text-[13px] font-black text-rose-300">🚫 {advice.do_not}</div>}
              </div>
            )}
          </Panel>
        </div>
      </div>

      <Panel title="📒 Your journal" bodyClass="max-h-[320px] overflow-auto p-3">
        {current.events.length === 0 ? <Empty>Tap “Army ready” to begin.</Empty> : (
          <ol className="space-y-1.5">
            {[...current.events].reverse().map(e => (
              <li key={e.id} className="flex items-center gap-3 rounded-sm border-2 border-ink-700 bg-ink-850 px-3 py-1.5 text-[13px]">
                <span className="font-mono text-[11px] text-slate-500">{timeOf(e.created_at)}</span>
                <b className="text-slate-200">{e.label}</b>
                {e.kind === 'battle_result' && <span className="font-semibold text-slate-400">{'⭐'.repeat(Number(e.data.stars))} {e.data.destruction}% · +{compactNumber(Number(e.data.gold))} gold</span>}
                {e.kind === 'base_found' && <span className="font-semibold text-slate-400">{compactNumber(Number(e.data.loot))} loot</span>}
                {['disconnected', 'app_closed', 'unsure'].includes(e.kind) && <Badge value="TROUBLE" tone="red" dot={false} />}
              </li>
            ))}
          </ol>
        )}
      </Panel>
    </div>
  )
}
