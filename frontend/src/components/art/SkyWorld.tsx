// Animated game-world backdrop behind every page: sky, sun rays, drifting
// clouds, floating islands and sparkles. Purely decorative.
export default function SkyWorld() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      <div className="absolute inset-0" style={{ background: 'linear-gradient(180deg,#8FD3FF 0%,#C2E8FF 38%,#EAF4FF 70%,#EAF4FF 100%)' }} />
      {/* sun with slowly rotating rays */}
      <div className="absolute -right-24 -top-24 h-[340px] w-[340px]">
        <svg viewBox="0 0 200 200" className="ray-spin h-full w-full opacity-60">
          {Array.from({ length: 12 }, (_, i) => (
            <path key={i} d="M100 100 L94 0 L106 0 Z" fill="#FFE27A" transform={`rotate(${i * 30} 100 100)`} />
          ))}
        </svg>
        <div className="absolute left-1/2 top-1/2 h-28 w-28 -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-[#FFC21A] bg-[#FFDB4D]" />
      </div>
      {/* clouds */}
      {[
        { top: '6%', scale: 1, dur: 70, delay: -10 },
        { top: '18%', scale: .7, dur: 95, delay: -50 },
        { top: '30%', scale: 1.2, dur: 120, delay: -80 },
        { top: '12%', scale: .55, dur: 85, delay: -30 },
      ].map((c, i) => (
        <div key={i} className="cloud" style={{ top: c.top, animationDuration: `${c.dur}s`, animationDelay: `${c.delay}s` }}>
          <svg width={180 * c.scale} height={70 * c.scale} viewBox="0 0 180 70">
            <path d="M30 60 Q8 60 10 44 Q12 28 34 30 Q38 10 62 12 Q80 0 100 14 Q122 6 134 24 Q160 20 164 40 Q176 60 150 60 Z" fill="#FFFFFF" stroke="#D4E2F7" strokeWidth="3" />
          </svg>
        </div>
      ))}
      {/* floating islands at the bottom edges */}
      <svg className="float-slow absolute -left-10 bottom-[8%] w-[260px] opacity-80" viewBox="0 0 260 120">
        <path d="M20 50 Q130 20 240 50 L200 80 Q130 120 60 80 Z" fill="#7BC96F" stroke="#4E9A43" strokeWidth="4" />
        <path d="M60 80 Q130 120 200 80 L170 105 Q130 125 90 105 Z" fill="#B9855A" stroke="#8A5E3B" strokeWidth="4" />
        <circle cx="90" cy="36" r="16" fill="#4E9A43" /><rect x="87" y="40" width="6" height="16" fill="#8A5E3B" />
      </svg>
      <svg className="float-slow absolute -right-8 bottom-[22%] w-[200px] opacity-70" style={{ animationDelay: '-1.5s' }} viewBox="0 0 200 110">
        <path d="M14 46 Q100 18 186 46 L156 72 Q100 106 44 72 Z" fill="#7BC96F" stroke="#4E9A43" strokeWidth="4" />
        <path d="M44 72 Q100 106 156 72 L132 92 Q100 110 68 92 Z" fill="#B9855A" stroke="#8A5E3B" strokeWidth="4" />
        <rect x="88" y="16" width="24" height="26" rx="3" fill="#FF8A1F" stroke="#C25600" strokeWidth="3" />
        <path d="M84 18 L100 4 L116 18 Z" fill="#FF4D61" stroke="#B81F33" strokeWidth="3" strokeLinejoin="round" />
      </svg>
      {/* sparkles */}
      {[[12, 22], [38, 9], [64, 26], [82, 40], [24, 52], [90, 14]].map(([l, t], i) => (
        <svg key={i} className="sparkle" style={{ left: `${l}%`, top: `${t}%`, animationDelay: `${i * 0.4}s` }} width="18" height="18" viewBox="0 0 20 20">
          <path d="M10 0 L12 8 L20 10 L12 12 L10 20 L8 12 L0 10 L8 8 Z" fill="#FFFFFF" />
        </svg>
      ))}
    </div>
  )
}

/** Night sky for the sidebar: dark gradient + twinkling stars + moon. */
export function NightSky() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      <div className="absolute inset-0" style={{ background: 'linear-gradient(180deg,#141C3A 0%,#23305E 60%,#2E3F78 100%)' }} />
      {Array.from({ length: 28 }, (_, i) => (
        <span key={i} className="twinkle absolute rounded-full bg-white"
          style={{ left: `${(i * 37) % 100}%`, top: `${(i * 53) % 96}%`, width: i % 4 ? 2 : 3, height: i % 4 ? 2 : 3, animationDelay: `${(i % 9) * 0.3}s` }} />
      ))}
      <div className="absolute right-5 top-24 h-8 w-8 rounded-full bg-[#FFF3B0] shadow-[0_0_24px_8px_rgba(255,243,176,.25)]" />
      <div className="absolute right-3 top-[88px] h-8 w-8 rounded-full bg-[#23305E]" />
    </div>
  )
}
