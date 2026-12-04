// Illustrated landscape for the Command Center hero (flat, animated SVG).
export default function HeroScene() {
  return (
    <svg viewBox="0 0 1200 300" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full" aria-hidden>
      <rect width="1200" height="300" fill="#F3E2C0" />
      {/* sun */}
      <circle cx="1060" cy="70" r="38" fill="#F0C85A" />
      <circle cx="1060" cy="70" r="52" fill="#F0C85A" opacity=".25">
        <animate attributeName="r" values="50;58;50" dur="4s" repeatCount="indefinite" />
      </circle>
      {/* clouds */}
      {[[60, 0], [140, 9], [90, 16]].map(([y, d], i) => (
        <g key={i} opacity=".9">
          <g>
            <ellipse cx="0" cy={y} rx="46" ry="16" fill="#FBF8F2" />
            <ellipse cx="30" cy={y - 10} rx="30" ry="16" fill="#FBF8F2" />
            <ellipse cx="-28" cy={y - 4} rx="24" ry="12" fill="#FBF8F2" />
            <animateTransform attributeName="transform" type="translate" from="-150 0" to="1350 0" dur={`${38 + d * 2}s`} begin={`-${d * 3}s`} repeatCount="indefinite" />
          </g>
        </g>
      ))}
      {/* hills */}
      <path d="M0 210 Q180 140 380 200 T760 190 T1200 180 V300 H0 Z" fill="#A9BC86" />
      <path d="M0 240 Q250 190 520 235 T1200 225 V300 H0 Z" fill="#8FA66B" />
      {/* path */}
      <path d="M140 300 Q420 250 640 262 T980 232" fill="none" stroke="#D9C49A" strokeWidth="16" strokeLinecap="round" />
      {/* village on the right */}
      <g transform="translate(960 214) scale(1 .55) rotate(45)">
        <rect x="-62" y="-62" width="124" height="124" fill="#C5B48C" stroke="#6E5E45" strokeWidth="5" rx="4" />
        <rect x="-16" y="-16" width="32" height="32" fill="#A63D2F" stroke="#4A3F33" strokeWidth="2" />
        <rect x="-50" y="-50" width="18" height="18" fill="#D9A441" /><rect x="32" y="-50" width="18" height="18" fill="#9B6BB0" />
        <rect x="-50" y="32" width="18" height="18" fill="#D9A441" /><rect x="32" y="32" width="18" height="18" fill="#5B4A3A" />
      </g>
      <g transform="translate(960 150)">
        <line x1="0" y1="0" x2="0" y2="40" stroke="#2B2622" strokeWidth="3" />
        <path d="M0 0 L26 7 L0 14 Z" fill="#C65D3B" stroke="#2B2622" strokeWidth="1.5">
          <animateTransform attributeName="transform" type="skewY" values="0;-8;0" dur="1.8s" repeatCount="indefinite" />
        </path>
      </g>
      {/* marching troops */}
      {[0, 1, 2, 3, 4].map(i => (
        <g key={i}>
          <circle r="7" fill="#2B2622" />
          <circle r="3" cy="-9" fill="#C65D3B" />
          <animateMotion dur="14s" begin={`-${i * 1.3}s`} repeatCount="indefinite" path="M200 292 Q420 248 640 258 T930 236" />
        </g>
      ))}
      {/* trees */}
      {[[60, 232], [300, 214], [700, 224], [1150, 220]].map(([x, y], i) => (
        <g key={i} transform={`translate(${x} ${y})`}>
          <rect x="-3" y="0" width="6" height="16" fill="#6E5E45" />
          <circle cy="-6" r="16" fill="#5E7D4A" />
        </g>
      ))}
    </svg>
  )
}
