// Word drawn as pixel blocks (5x7 glyphs). It is artwork, not a font, so the
// app keeps Inter everywhere and the title still gets an arcade look.
const GLYPHS: Record<string, string[]> = {
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
}

export default function PixelWord({ parts, px = 8, className }: { parts: [string, string][]; px?: number; className?: string }) {
  const rects: { x: number; y: number; c: string }[] = []
  let col = 0
  for (const [word, color] of parts) {
    for (const ch of word) {
      const g = GLYPHS[ch.toUpperCase()]
      if (g) g.forEach((row, y) => [...row].forEach((bit, x) => { if (bit === '1') rects.push({ x: col + x, y, c: color }) }))
      col += 6
    }
  }
  const w = col - 1
  return (
    <svg viewBox={`0 0 ${w} 7`} width={w * px} height={7 * px} className={className} shapeRendering="crispEdges" role="img" aria-label={parts.map(p => p[0]).join('')}>
      {rects.map((r, i) => <rect key={i} x={r.x} y={r.y} width={1.02} height={1.02} fill={r.c} />)}
    </svg>
  )
}
