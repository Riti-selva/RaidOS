// Celebration effects: confetti bursts and floating loot coins.
// `useCelebrations` watches the live run and fires effects on real events:
//   * raid finished  -> coins float up with the gold gained
//   * victory        -> small confetti burst
//   * run completed  -> big confetti
import { useEffect, useRef, useState } from 'react'
import type { ExecutionDetail } from '../../types'
import { compactNumber } from '../../utils/format'
import { sfx } from '../../utils/sfx'

const COLORS = ['#FF7A00', '#FFC21A', '#2FB84F', '#8E5BFF', '#2F9BFF', '#FFD23F']

interface Burst { id: number; pieces: number; big: boolean }
interface Coin { id: number; text: string }

export function useCelebrations(live: ExecutionDetail | null) {
  const [bursts, setBursts] = useState<Burst[]>([])
  const [coins, setCoins] = useState<Coin[]>([])
  const last = useRef<{ id: string; done: number; status: string } | null>(null)

  useEffect(() => {
    if (!live) return
    const ex = live.execution
    const prev = last.current
    last.current = { id: ex.id, done: ex.raids_completed, status: ex.status }
    if (!prev || prev.id !== ex.id) return
    const now = Date.now()
    if (ex.raids_completed > prev.done) {
      const r = ex.raid_results?.[ex.raid_results.length - 1]
      if (r) {
        setCoins(c => [...c, { id: now, text: `+${compactNumber(r.loot_gained.gold)} gold` }])
        sfx.coin()
        if (r.victory) setBursts(b => [...b, { id: now, pieces: 26, big: false }])
      }
    }
    if (ex.status === 'COMPLETED' && prev.status !== 'COMPLETED') {
      setBursts(b => [...b, { id: now + 1, pieces: 90, big: true }])
    }
  }, [live])

  useEffect(() => {
    if (!bursts.length && !coins.length) return
    const t = setTimeout(() => { setBursts([]); setCoins([]) }, 3200)
    return () => clearTimeout(t)
  }, [bursts, coins])

  return { bursts, coins }
}

export function Confetti({ pieces = 40, big = false }: { pieces?: number; big?: boolean }) {
  return (
    <div className={`pointer-events-none ${big ? 'fixed inset-0 z-50' : 'absolute inset-0 z-20'} overflow-hidden`} aria-hidden>
      {Array.from({ length: pieces }, (_, i) => {
        const left = (i * 37) % 100
        const delay = (i % 10) * 0.06
        const dur = 1.6 + (i % 7) * 0.18
        const size = 6 + (i % 4) * 2
        return (
          <span key={i} className="confetti-piece" style={{
            left: `${left}%`, width: size, height: size * 0.5, background: COLORS[i % COLORS.length],
            animationDelay: `${delay}s`, animationDuration: `${dur}s`, borderRadius: i % 3 === 0 ? 999 : 2,
          }} />
        )
      })}
    </div>
  )
}

export function FloatingCoins({ text }: { text: string }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 top-1/3 z-20 flex justify-center" aria-hidden>
      <div className="coin-float flex items-center gap-1.5 rounded-full border-2 border-amber-400 bg-amber-950 px-3 py-1 font-mono text-[13px] font-bold text-amber-300 shadow-note">
        <span className="coin-spin inline-block">🪙</span>{text}
      </div>
    </div>
  )
}

/** Renders whatever the hook produced; place inside a `relative` container. */
export function CelebrationLayer({ live }: { live: ExecutionDetail | null }) {
  const { bursts, coins } = useCelebrations(live)
  return (
    <>
      {bursts.map(b => <Confetti key={b.id} pieces={b.pieces} big={b.big} />)}
      {coins.map(c => <FloatingCoins key={c.id} text={c.text} />)}
    </>
  )
}
