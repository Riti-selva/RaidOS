// "Raidy", the RaidOS mascot: an original cartoon robot-knight.
// Moods change the face and pose so the app can "talk" about what is happening.
export type Mood = 'happy' | 'thinking' | 'worried' | 'alert' | 'celebrate' | 'sleeping'

export default function Mascot({ mood = 'happy', size = 96, bob = true }: { mood?: Mood; size?: number; bob?: boolean }) {
  const armsUp = mood === 'celebrate'
  return (
    <svg viewBox="0 0 120 130" width={size} height={size * 130 / 120} role="img" aria-label={`Raidy the mascot, ${mood}`}
      className={bob ? 'raidy-bob' : undefined} style={{ overflow: 'visible' }}>
      {/* shadow */}
      <ellipse cx="60" cy="124" rx="30" ry="5" fill="#2B2622" opacity=".12" />
      {/* antenna + flag */}
      <line x1="60" y1="14" x2="60" y2="30" stroke="#2B2622" strokeWidth="3" strokeLinecap="round" />
      <path d="M60 14 L80 19 L60 25 Z" fill="#D9A441" stroke="#2B2622" strokeWidth="2" strokeLinejoin="round">
        <animateTransform attributeName="transform" type="skewY" values="0;-6;0" dur="1.6s" repeatCount="indefinite" />
      </path>
      {/* arms */}
      <g stroke="#2B2622" strokeWidth="3" strokeLinecap="round" fill="#C65D3B">
        {armsUp
          ? <><path d="M30 86 L14 58" fill="none" /><circle cx="13" cy="55" r="6" /><path d="M90 86 L106 58" fill="none" /><circle cx="107" cy="55" r="6" /></>
          : <><path d="M30 88 L16 102" fill="none" /><circle cx="14" cy="104" r="6" /><path d="M90 88 L104 102" fill="none" /><circle cx="106" cy="104" r="6" /></>}
      </g>
      {/* body */}
      <rect x="32" y="76" width="56" height="40" rx="12" fill="#FBF8F2" stroke="#2B2622" strokeWidth="3" />
      <path d="M60 84 l10 4 v8 c0 7 -5 11 -10 13 c-5 -2 -10 -6 -10 -13 v-8 z" fill="#5E7D4A" stroke="#2B2622" strokeWidth="2" />
      <path d="M55 96 l4 4 l7 -8" fill="none" stroke="#FBF8F2" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      {/* head / helmet */}
      <rect x="22" y="28" width="76" height="54" rx="22" fill="#C65D3B" stroke="#2B2622" strokeWidth="3" />
      <rect x="31" y="40" width="58" height="32" rx="14" fill="#2B2622" />
      <circle cx="28" cy="62" r="4" fill="#D9A441" stroke="#2B2622" strokeWidth="2" />
      <circle cx="92" cy="62" r="4" fill="#D9A441" stroke="#2B2622" strokeWidth="2" />
      {/* face by mood */}
      <Face mood={mood} />
      {/* extras */}
      {mood === 'worried' && <path d="M93 38 q4 7 0 10 q-4 -3 0 -10 z" fill="#8FC1D9" stroke="#2B2622" strokeWidth="1.5" />}
      {mood === 'alert' && <g><rect x="101" y="18" width="7" height="18" rx="3" fill="#A63D2F" /><circle cx="104.5" cy="42" r="3.5" fill="#A63D2F" /></g>}
      {mood === 'thinking' && <g fill="#7A7066"><circle cx="100" cy="30" r="3" /><circle cx="107" cy="22" r="4" /><circle cx="114" cy="12" r="5" /></g>}
      {mood === 'sleeping' && <g fontFamily="Fraunces, Georgia, serif" fontWeight="700" fill="#7A7066"><text x="96" y="30" fontSize="14">z</text><text x="104" y="18" fontSize="18">Z</text></g>}
      {mood === 'celebrate' && <g fill="#D9A441" stroke="#2B2622" strokeWidth="1.2">
        <path d="M10 30 l3 6 l6 1 l-5 4 l1 6 l-5 -3 l-5 3 l1 -6 l-5 -4 l6 -1 z" />
        <path d="M108 26 l2.5 5 l5 1 l-4 3 l1 5 l-4.5 -2.5 l-4.5 2.5 l1 -5 l-4 -3 l5 -1 z" />
      </g>}
    </svg>
  )
}

function Face({ mood }: { mood: Mood }) {
  const eye = '#FBF8F2'
  switch (mood) {
    case 'sleeping':
      return <g stroke={eye} strokeWidth="3" strokeLinecap="round" fill="none"><path d="M42 56 q6 4 12 0" /><path d="M66 56 q6 4 12 0" /></g>
    case 'worried':
      return <g>
        <path d="M40 48 l12 4 M80 48 l-12 4" stroke={eye} strokeWidth="2.5" strokeLinecap="round" />
        <circle cx="48" cy="58" r="4.5" fill={eye} /><circle cx="72" cy="58" r="4.5" fill={eye} />
        <ellipse cx="60" cy="67" rx="4" ry="3" fill={eye} />
      </g>
    case 'alert':
      return <g><circle cx="48" cy="55" r="6.5" fill={eye} /><circle cx="72" cy="55" r="6.5" fill={eye} />
        <circle cx="48" cy="55" r="2.5" fill="#2B2622" /><circle cx="72" cy="55" r="2.5" fill="#2B2622" />
        <rect x="55" y="64" width="10" height="4" rx="2" fill={eye} /></g>
    case 'thinking':
      return <g><path d="M42 55 h12" stroke={eye} strokeWidth="3.5" strokeLinecap="round" /><circle cx="72" cy="55" r="5" fill={eye} />
        <path d="M52 66 q8 -3 16 0" stroke={eye} strokeWidth="2.5" fill="none" strokeLinecap="round" /></g>
    case 'celebrate':
      return <g stroke={eye} strokeWidth="3.5" strokeLinecap="round" fill="none"><path d="M42 57 q6 -7 12 0" /><path d="M66 57 q6 -7 12 0" />
        <path d="M48 63 q12 10 24 0" fill={eye} /></g>
    default: // happy
      return <g><ellipse cx="48" cy="55" rx="4.5" ry="5.5" fill={eye} /><ellipse cx="72" cy="55" rx="4.5" ry="5.5" fill={eye} />
        <path d="M50 64 q10 7 20 0" stroke={eye} strokeWidth="3" fill="none" strokeLinecap="round" /></g>
  }
}

/** Mascot with a speech bubble. */
export function MascotSays({ mood, children, size = 72, tone = 'cream' }: {
  mood: Mood; children: React.ReactNode; size?: number; tone?: 'cream' | 'red' | 'amber' | 'green'
}) {
  const bubble = {
    cream: 'border-ink-600 bg-ink-900',
    red: 'border-rose-400/60 bg-rose-900',
    amber: 'border-amber-400/70 bg-amber-950',
    green: 'border-emerald-400/50 bg-emerald-900',
  }[tone]
  return (
    <div className="flex items-end gap-3">
      <div className="shrink-0"><Mascot mood={mood} size={size} /></div>
      <div className={`relative mb-4 rounded-2xl border-2 px-4 py-2.5 text-[13.5px] leading-snug text-slate-200 shadow-paper ${bubble}`}>
        <span className={`absolute -left-[9px] bottom-3 h-4 w-4 rotate-45 border-b-2 border-l-2 ${bubble}`} />
        <span className="relative">{children}</span>
      </div>
    </div>
  )
}
