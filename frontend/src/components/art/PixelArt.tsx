// Original pixel-art characters for the crimson pixel theme.
// Each sprite is a grid of palette letters ('.' = transparent), drawn as crisp SVG squares.
import { memo } from 'react'

type Palette = Record<string, string>

/** An animated part of a sprite: cells matching `test` move together around `origin` (sprite pixels). */
interface Part { test: (x: number, y: number, c: string, extra: boolean) => boolean; className: string; origin: string }

function Sprite({ rows, palette, px = 6, extra = [], parts = [], className, title }: {
  rows: string[]; palette: Palette; px?: number; extra?: [number, number, string][]; parts?: Part[]; className?: string; title?: string
}) {
  const w = Math.max(...rows.map(r => r.length), ...extra.map(([x]) => x + 1))
  const h = Math.max(rows.length, ...extra.map(([, y]) => y + 1))
  // group cells: body (static) + one group per animated part
  const groups: [number, number, string][][] = parts.map(() => [])
  const body: [number, number, string][] = []
  const add = (x: number, y: number, c: string, isExtra: boolean) => {
    if (c === '.' || !palette[c]) return
    const k = parts.findIndex(p => p.test(x, y, c, isExtra))
    ;(k >= 0 ? groups[k] : body).push([x, y, palette[c]])
  }
  rows.forEach((r, y) => [...r].forEach((c, x) => add(x, y, c, false)))
  extra.forEach(([x, y, c]) => add(x, y, c, true))
  const draw = (cells: [number, number, string][]) => cells.map(([x, y, fill], i) => <rect key={i} x={x} y={y} width={1.02} height={1.02} fill={fill} />)
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width={w * px} height={h * px} shapeRendering="crispEdges" className={className} role="img" aria-label={title} style={{ overflow: 'visible' }}>
      <g className="idle-breathe">{draw(body)}</g>
      {parts.map((p, k) => <g key={k} className={p.className} style={{ transformOrigin: p.origin }}>{draw(groups[k])}</g>)}
    </svg>
  )
}

const KNIGHT_PAL: Palette = {
  k: '#120505', h: '#5A2E1C', s: '#E3A47C', f: '#ECE3DA', r: '#C2281E', R: '#6E140F',
  g: '#E8A93A', G: '#1F4A40', b: '#3B2316', m: '#D5DCE2', w: '#8A6A3A',
}
const KNIGHT = [
  '....kkkkkkk.....',
  '...khhhhhhhk....',
  '..khhhhhhhhhk...',
  '..khsskssksshk..',
  '..khsssssssshk..',
  '..khhssssssshk..',
  '..khhhhsshhhhk..',
  '..kfhhhhhhhhfk..',
  '.kffhhhhhhhhffk.',
  'kfffffhhhhfffffk',
  'kffrrrfhhfrrrffk',
  'krrrgrrffrrgrrrk',
  'krrRgrrGGrrgRrrk',
  'ksrRgrGGGGrgRrsk',
  'ksrRgbbbbbbgRrsk',
  '..kRgrrggrrgRk..',
  '..kRgrrRRrrgRk..',
  '..kRgrRkkRrgRk..',
  '..kRgrRk.kRrgRk.',
  '..kggggk.kggggk.',
  '...kGGk...kGGk..',
  '...kGGk...kGGk..',
  '...kbbk...kbbk..',
  '..kbbbk...kbbbk.',
  '..kkkkk...kkkkk.',
]
const KNIGHT_SWORD: [number, number, string][] = [
  [15, 13, 'w'], [16, 13, 'w'], [16, 14, 'm'], [17, 15, 'm'], [18, 16, 'm'], [19, 17, 'm'], [20, 18, 'm'], [21, 19, 'm'], [22, 20, 'k'],
]

const DRAGON_PAL: Palette = {
  k: '#120505', r: '#D8341F', R: '#7A1610', o: '#FF7A1F', y: '#FFC94D', w: '#F0E6DC', e: '#FFE14D',
}
const DRAGON = [
  'kk.............w...w',
  'krk...........kwk.kwk',
  'krrk..........krrrrrk',
  'krorrk.......krrrrrrrk',
  'kroorrk.....krrkeerrrrk',
  'krooorrk....krrrrrrrrrrkk',
  'krroooorrk..kRrrrrrrrrrrk',
  '.kroooooorrkkRRrrryyykkk',
  '.krrooooooorrrRRrryyk',
  '..krrroooorrrrrRryyk',
  '...kkrrrorrrrrrrryyk',
  '......krrrrrrrrryyyk',
  '....kkrrrrrrrrrryyyk',
  '..kkrrrkrrrrrrrryyk',
  '.krrRk.krRrrrRrrrk',
  'krRRk..krRk.krRrk',
  'kRRk...kRk...kRk',
  'kkk...kwkwk.kwkwk',
]

const GOBLIN_PAL: Palette = {
  k: '#120505', n: '#9A5226', N: '#5A2E14', g: '#62C23D', G: '#2F7A22', y: '#FFD23F', e: '#FF3B2F', t: '#F4EEE8', c: '#6B4A2E',
}
const GOBLIN = [
  '.........kk',
  '........knnk',
  '.......knnnk',
  '......knnnnk',
  '.....knnnnnnk',
  '...kkknnynnnnkk',
  '..kNNNNNNNNNNNNk',
  'kk..kggggggggk..kk',
  'kgkkggkeggkeggkkgk',
  '.kggggggggggggggk',
  '..kkgggtgtgtgggkk',
  '....kgggggggggk',
  '...kccccGGccccck',
  '..kgcccccccccccgk',
  '..kgccyccccccycgk',
  '..kgcccccccccccgk',
  '...kccccNNNccccck',
  '....kcccNNNccck',
  '....kGGk..kGGk',
  '....kGGk..kGGk',
  '...kNNNk..kNNNk',
  '...kkkkk..kkkkk',
]

export const PixelKnight = memo(({ px = 6, className }: { px?: number; className?: string }) =>
  <Sprite rows={KNIGHT} palette={KNIGHT_PAL} extra={KNIGHT_SWORD} px={px} className={className} title="Pixel knight"
    parts={[{ test: (_x, _y, _c, isExtra) => isExtra, className: 'idle-sword', origin: '15.5px 13.5px' }]} />)
export const PixelDragon = memo(({ px = 6, className }: { px?: number; className?: string }) =>
  <Sprite rows={DRAGON} palette={DRAGON_PAL} px={px} className={className} title="Pixel dragon"
    parts={[
      { test: (x, y) => x <= 10 && y <= 10, className: 'idle-wing', origin: '10px 9px' },
      { test: (_x, _y, c) => c === 'e', className: 'idle-blink', origin: '15px 4.5px' },
    ]} />)
export const PixelGoblin = memo(({ px = 6, className }: { px?: number; className?: string }) =>
  <Sprite rows={GOBLIN} palette={GOBLIN_PAL} px={px} className={className} title="Pixel goblin"
    parts={[{ test: (_x, _y, c) => c === 'e', className: 'idle-blink', origin: '9px 8.5px' }]} />)

/** Small red pixel squares used as corner decoration (top corners of the page). */
export function PixelSquares({ flip = false }: { flip?: boolean }) {
  const cells = [[0, 0, 1], [2, 0, .6], [1, 1, .9], [3, 1, .35], [0, 2, .5], [2, 2, .8], [4, 0, .3], [1, 3, .4]]
  return (
    <svg viewBox="0 0 5 4" width={50} height={40} shapeRendering="crispEdges" aria-hidden style={flip ? { transform: 'scaleX(-1)' } : undefined}>
      {cells.map(([x, y, o], i) => <rect key={i} x={x} y={y} width={1} height={1} fill="#E8301F" opacity={o} />)}
    </svg>
  )
}
