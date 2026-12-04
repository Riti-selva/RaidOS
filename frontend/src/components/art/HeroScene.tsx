// Illustrated landscape for the Command Center hero (flat, animated SVG).
export default function HeroScene() {
  return (
    <svg viewBox="0 0 1200 300" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full" aria-hidden>
      <rect width="1200" height="300" fill="#9DD8FF" />
      {/* sun */}
      <circle cx="1060" cy="70" r="38" fill="#FFD23F" />
      <circle cx="1060" cy="70" r="52" fill="#FFD23F" opacity=".25">
        <animate attributeName="r" values="50;58;50" dur="4s" repeatCount="indefinite" />
      </circle>
      {/* clouds */}
      {[[60, 0], [140, 9], [90, 16]].map(([y, d], i) => (
        <g key={i} opacity=".9">
          <g>
            <ellipse cx="0" cy={y} rx="46" ry="16" fill="#FFFFFF" />
            <ellipse cx="30" cy={y - 10} rx="30" ry="16" fill="#FFFFFF" />
            <ellipse cx="-28" cy={y - 4} rx="24" ry="12" fill="#FFFFFF" />
            <animateTransform attributeName="transform" type="translate" from="-150 0" to="1350 0" dur={`${38 + d * 2}s`} begin={`-${d * 3}s`} repeatCount="indefinite" />
          </g>
        </g>
      ))}
      {/* hills */}
      <path d="M0 210 Q180 140 380 200 T760 190 T1200 180 V300 H0 Z" fill="#8FDB6F" />
      <path d="M0 240 Q250 190 520 235 T1200 225 V300 H0 Z" fill="#5FC24E" />
      {/* path */}
      <path d="M140 300 Q420 250 640 262 T980 232" fill="none" stroke="#F2D58A" strokeWidth="16" strokeLinecap="round" />
      {/* village on the right */}
      <g transform="translate(960 214) scale(1 .55) rotate(45)">
        <rect x="-62" y="-62" width="124" height="124" fill="#C5B48C" stroke="#6E5E45" strokeWidth="5" rx="4" />
        <rect x="-16" y="-16" width="32" height="32" fill="#FF4D61" stroke="#4A3F33" strokeWidth="2" />
        <rect x="-50" y="-50" width="18" height="18" fill="#FFC21A" /><rect x="32" y="-50" width="18" height="18" fill="#B05BFF" />
        <rect x="-50" y="32" width="18" height="18" fill="#FFC21A" /><rect x="32" y="32" width="18" height="18" fill="#5B4A3A" />
      </g>
      <g transform="translate(960 150)">
        <line x1="0" y1="0" x2="0" y2="40" stroke="#1B2547" strokeWidth="3" />
        <path d="M0 0 L26 7 L0 14 Z" fill="#FF7A00" stroke="#1B2547" strokeWidth="1.5">
          <animateTransform attributeName="transform" type="skewY" values="0;-8;0" dur="1.8s" repeatCount="indefinite" />
        </path>
      </g>
      {/* marching troops */}
      {[0, 1, 2, 3, 4].map(i => (
        <g key={i}>
          <circle r="7" fill="#1B2547" />
          <circle r="3" cy="-9" fill="#FF7A00" />
          <animateMotion dur="14s" begin={`-${i * 1.3}s`} repeatCount="indefinite" path="M200 292 Q420 248 640 258 T930 236" />
        </g>
      ))}
      {/* trees */}
      {[[60, 232], [300, 214], [700, 224], [1150, 220]].map(([x, y], i) => (
        <g key={i} transform={`translate(${x} ${y})`}>
          <rect x="-3" y="0" width="6" height="16" fill="#6E5E45" />
          <circle cy="-6" r="16" fill="#2FB84F" />
        </g>
      ))}
    </svg>
  )
}
