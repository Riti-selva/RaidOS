// Arcade-style boot screen shown once per browser session.
// The loading bar is real: it waits for the backend's health check (journal,
// game server, failsafes) before the "Enter" button appears. The Enter click
// also unlocks the browser's audio, so the sound effects work afterwards.
import { useEffect, useState } from 'react'
import { api } from '../services/api'
import { usePrefs } from '../context/PrefsContext'
import { sfx } from '../utils/sfx'
import PixelWord from './art/PixelWord'
import { PixelKnight } from './art/PixelArt'

const KEY = 'raidos-booted'
interface Line { label: string; state: 'wait' | 'ok' | 'warn' }

export default function BootGate() {
  const prefs = usePrefs()
  const [open, setOpen] = useState(() => { try { return !sessionStorage.getItem(KEY) } catch { return false } })
  const [leaving, setLeaving] = useState(false)
  const [pct, setPct] = useState(0)
  const [lines, setLines] = useState<Line[]>([])
  const [ready, setReady] = useState(false)

  useEffect(() => {
    if (!open) return
    let alive = true
    const steps = ['Opening the journal', 'Contacting the game server', 'Checking failsafes', 'Waking up the village']
    ;(async () => {
      let comps: { name: string; status: string }[] = []
      let reachable = true
      try { comps = (await api.health()).components } catch { reachable = false }
      for (let i = 0; i < steps.length && alive; i++) {
        setLines(l => [...l, { label: steps[i], state: 'wait' }])
        await new Promise(r => setTimeout(r, 320))
        const bad = !reachable || (i < comps.length && comps[i]?.status === 'down')
        setLines(l => l.map((x, j) => (j === i ? { ...x, state: bad ? 'warn' : 'ok' } : x)))
      }
      if (alive) setReady(true)
    })()
    return () => { alive = false }
  }, [open])

  // the bar creeps up to 88% while checks run, then completes when they finish
  useEffect(() => {
    if (!open) return
    const tick = window.setInterval(() => setPct(p => Math.min(p + 3, ready ? 100 : 88)), 40)
    return () => window.clearInterval(tick)
  }, [open, ready])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') enter(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  function enter(withSound: boolean) {
    try { sessionStorage.setItem(KEY, '1') } catch { /* private mode */ }
    if (!withSound && prefs.sound) void prefs.set({ sound: false })
    if (withSound) sfx.recover()
    setLeaving(true)
    window.setTimeout(() => setOpen(false), 550)
  }

  if (!open) return null
  return (
    <div className={`boot fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#07030A] text-center ${leaving ? 'boot-out' : ''}`}>
      <div className="crt pointer-events-none absolute inset-0" />
      <p className="font-mono text-[12px] font-semibold tracking-[.25em] text-[#FFC14A]">PLAYER 1 · RAIDOS.EXE</p>
      <PixelWord parts={[['RAID', '#F4EDEE'], ['OS', '#E8301F']]} px={11} className="boot-title mt-4" />
      <div className="raidy-bob mt-7"><PixelKnight px={7} /></div>

      <div className="mt-6 h-5 w-[min(320px,80vw)] border-2 border-[#D9D2D4] p-[3px]">
        <div className="h-full bg-[#E8301F] shadow-[0_0_10px_#E8301F] transition-[width] duration-100" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-3 font-mono text-[13px] font-semibold tracking-[.2em] text-[#FFC14A]">{ready ? 'READY' : `LOADING ${pct}%`}</p>

      <ul className="mt-4 h-[88px] w-[min(320px,80vw)] text-left font-mono text-[12px] text-slate-400">
        {lines.map(l => (
          <li key={l.label} className="flex justify-between">
            <span>&gt; {l.label}</span>
            <span className={l.state === 'ok' ? 'text-emerald-400' : l.state === 'warn' ? 'text-amber-400' : 'caret'}>{l.state === 'ok' ? 'OK' : l.state === 'warn' ? 'OFFLINE' : '…'}</span>
          </li>
        ))}
      </ul>

      <div className={`flex flex-col items-center transition-all duration-500 ${ready ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-3 opacity-0'}`}>
        <p className="text-[16px] font-semibold text-slate-100">Your village is ready!</p>
        <button className="btn-primary mt-3 !rounded-full !px-7 !py-3 text-[16px]" onClick={() => enter(true)} autoFocus={ready}>Enter the village →</button>
        <p className="mt-3 text-[12px] text-slate-500">🔊 Best with the sound on · <button className="underline hover:text-slate-300" onClick={() => enter(false)}>enter muted</button></p>
      </div>
    </div>
  )
}
