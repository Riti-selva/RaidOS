// Page backdrop: black-red night with drifting red smoke, a distant castle
// silhouette and rising embers (the reference's atmosphere). Decorative only.
export default function SkyWorld() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      <div className="absolute inset-0" style={{ background: 'radial-gradient(ellipse at 50% 0%, #3A0A08 0%, #170404 45%, #0B0303 80%)' }} />
      {/* smoke */}
      {[{ top: '8%', s: 1.3, d: 90, o: .35 }, { top: '35%', s: 1.8, d: 140, o: .22 }, { top: '62%', s: 1.5, d: 110, o: .28 }, { top: '80%', s: 2.2, d: 160, o: .2 }].map((c, i) => (
        <div key={i} className="cloud" style={{ top: c.top, animationDuration: `${c.d}s`, animationDelay: `${-i * 37}s`, opacity: c.o }}>
          <svg width={420 * c.s} height={120 * c.s} viewBox="0 0 420 120">
            <defs><radialGradient id={`sm${i}`}><stop offset="0" stopColor="#8E1B12" /><stop offset="1" stopColor="#8E1B12" stopOpacity="0" /></radialGradient></defs>
            <ellipse cx="210" cy="60" rx="210" ry="60" fill={`url(#sm${i})`} />
          </svg>
        </div>
      ))}
      {/* castle silhouette along the bottom */}
      <svg className="absolute bottom-0 left-0 w-full opacity-60" viewBox="0 0 1200 160" preserveAspectRatio="xMidYMax slice">
        <path fill="#1A0505" d="M0 160V120h40V80h14v-12h10v12h14v40h50V96h10V60h8V44h8v16h8v36h10v24h120v-30h12V70h10v20h12v30h140V90h16V40h10V20h12v20h10v50h16v30h160V78h12V58h8V40h8v18h8v20h12v42h90V96h14V72h8v24h14v24h120v40z" />
        {[[66, 104], [146, 84], [418, 82], [430, 62], [742, 96], [1040, 104]].map(([x, y], i) => (
          <rect key={i} x={x} y={y} width="4" height="6" fill="#FF6A1F" opacity=".8" className="twinkle" style={{ animationDelay: `${i * .5}s` }} />
        ))}
      </svg>
      {/* embers */}
      {Array.from({ length: 22 }, (_, i) => (
        <span key={i} className="ember absolute block h-[3px] w-[3px] bg-[#FF6A1F]"
          style={{ left: `${(i * 47) % 100}%`, bottom: `${(i * 13) % 30}%`, animationDelay: `${(i % 11) * 0.7}s`, animationDuration: `${6 + (i % 5)}s` }} />
      ))}
    </div>
  )
}
