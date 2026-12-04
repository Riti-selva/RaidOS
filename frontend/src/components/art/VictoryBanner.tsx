// Game-style "VICTORY!" banner shown when a run completes (real status change only).
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { ExecutionDetail } from '../../types'
import { compactNumber } from '../../utils/format'
import { Confetti } from './Effects'
import Mascot from './Mascot'
import { sfx } from '../../utils/sfx'

interface Shown { id: string; raids: number; total: number; stars: number; gold: number; recoveries: number }

export default function VictoryBanner({ live }: { live: ExecutionDetail | null }) {
  const [shown, setShown] = useState<Shown | null>(null)
  const prev = useRef<{ id: string; status: string } | null>(null)
  const navigate = useNavigate()

  useEffect(() => {
    if (!live) return
    const ex = live.execution
    const before = prev.current
    prev.current = { id: ex.id, status: ex.status }
    if (before && before.id === ex.id && before.status !== 'COMPLETED' && ex.status === 'COMPLETED') {
      const results = ex.raid_results ?? []
      sfx.victory()
      setShown({
        id: ex.id, raids: ex.raids_completed, total: ex.total_raids, recoveries: ex.recovery_count,
        stars: results.reduce((a, r) => a + r.stars, 0),
        gold: results.reduce((a, r) => a + (r.loot_gained?.gold ?? 0), 0),
      })
    }
  }, [live])

  useEffect(() => {
    if (!shown) return
    const t = setTimeout(() => setShown(null), 9000)
    return () => clearTimeout(t)
  }, [shown])

  if (!shown) return null
  return (
    <div className="absolute inset-0 z-40 grid place-items-center bg-black/70" onClick={() => setShown(null)}>
      <Confetti pieces={80} big />
      <div className="relative" onClick={e => e.stopPropagation()}>
        <svg viewBox="0 0 400 400" className="ray-spin absolute left-1/2 top-1/2 -z-10 h-[620px] w-[620px] -translate-x-1/2 -translate-y-1/2 opacity-70">
          {Array.from({ length: 16 }, (_, i) => <path key={i} d="M200 200 L188 0 L212 0 Z" fill="#E8301F" transform={`rotate(${i * 22.5} 200 200)`} />)}
        </svg>
        <div className="panel banner-in flex w-[460px] flex-col items-center px-8 pb-6 pt-4 text-center">
          <div className="-mt-20"><Mascot mood="celebrate" size={120} /></div>
          <div className="relative mt-2 font-display text-[48px] font-black leading-none text-slate-100 [text-shadow:4px_4px_0_#E8301F]">
            VICTORY!
          </div>
          <div className="mt-4 flex items-end gap-2">
            {[0, 1, 2].map(i => (
              <svg key={i} viewBox="0 0 24 24" className="pop-in" style={{ width: i === 1 ? 64 : 50, animationDelay: `${300 + i * 180}ms` }}>
                <path d="M12 1.8l3.1 6.4 7 .9-5.1 4.9 1.3 7-6.3-3.4-6.3 3.4 1.3-7L1.9 9.1l7-.9z" fill="#FFC21A" stroke="#A86A00" strokeWidth="1.6" strokeLinejoin="round" />
              </svg>
            ))}
          </div>
          <div className="mt-3 grid w-full grid-cols-3 gap-2">
            {[['⚔️', `${shown.raids}/${shown.total}`, 'raids'], ['🪙', compactNumber(shown.gold), 'gold'], ['⭐', shown.stars, 'stars']].map(([e, v, l]) => (
              <div key={String(l)} className="border border-ink-600 bg-black/40 py-2">
                <div className="text-[20px]">{e}</div>
                <div className="font-display text-[22px] font-extrabold leading-tight text-slate-100">{v}</div>
                <div className="label mt-1">{l}</div>
              </div>
            ))}
          </div>
          <p className="mt-3 text-[13.5px] font-bold text-slate-300">
            {shown.recoveries} recoveries handled · <span className="text-emerald-300">0 repeated actions</span>
          </p>
          <div className="mt-4 flex gap-2">
            <button className="btn-primary !px-5 !py-2" onClick={() => { setShown(null); navigate(`/history?run=${shown.id}`) }}>See report</button>
            <button className="btn-ghost !px-5 !py-2" onClick={() => setShown(null)}>Close</button>
          </div>
        </div>
      </div>
    </div>
  )
}
