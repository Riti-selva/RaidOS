// Illustrated, animated "game screen" for the mock simulator.
// Original isometric art (pure SVG, no external assets): a village on a grass
// island with a town hall, mines, crystal tanks, cannons, watch towers, a forge,
// stone walls and an army camp. The scene comes from the simulator's real
// state (sim.state); overlays come from what RaidOS can see (sim.display_state).
import type { ReactNode } from 'react'
import type { SimulatorSnapshot } from '../types'
import { compactNumber } from '../utils/format'

const W = 480
const H = 250
const TW = 28          // tile width
const TH = 14          // tile height
const N = 13           // island is N x N tiles
const OX = W / 2
const OY = 30
const SANS = 'Inter, system-ui, sans-serif'
const BRUSH = '"Rubik Wet Paint", Inter, sans-serif'
const MONO = '"JetBrains Mono", monospace'

type P = [number, number]
const iso = (gx: number, gy: number): P => [OX + ((gx - gy) * TW) / 2, OY + ((gx + gy) * TH) / 2]
const up = ([x, y]: P, h: number): P => [x, y - h]
const lerp = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
const pts = (...p: P[]) => p.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')

// ---------------------------------------------------------------- primitives
type Shade = [string, string, string] // top, left, right

function corners(gx: number, gy: number, w: number, d: number, inset: number) {
  const x0 = gx + inset, y0 = gy + inset, x1 = gx + w - inset, y1 = gy + d - inset
  return { A: iso(x0, y0), B: iso(x1, y0), C: iso(x1, y1), D: iso(x0, y1) }
}

function Box({ gx, gy, w, d, h, shade, inset = 0.12 }: { gx: number; gy: number; w: number; d: number; h: number; shade: Shade; inset?: number }) {
  const { A, B, C, D } = corners(gx, gy, w, d, inset)
  return (
    <g stroke="#2A1810" strokeWidth={0.7} strokeLinejoin="round">
      <polygon points={pts(D, C, up(C, h), up(D, h))} fill={shade[1]} />
      <polygon points={pts(C, B, up(B, h), up(C, h))} fill={shade[2]} />
      <polygon points={pts(up(A, h), up(B, h), up(C, h), up(D, h))} fill={shade[0]} />
    </g>
  )
}

function Roof({ gx, gy, s, h, rise, colors, inset = 0.05 }: { gx: number; gy: number; s: number; h: number; rise: number; colors: [string, string]; inset?: number }) {
  const { B, C, D } = corners(gx, gy, s, s, inset)
  const [cx, cy] = up(iso(gx + s / 2, gy + s / 2), h + rise)
  const apex: P = [cx, cy]
  return (
    <g stroke="#2A1810" strokeWidth={0.7} strokeLinejoin="round">
      <polygon points={pts(apex, up(D, h), up(C, h))} fill={colors[0]} />
      <polygon points={pts(apex, up(C, h), up(B, h))} fill={colors[1]} />
    </g>
  )
}

// ---------------------------------------------------------------- palettes
interface Theme { stone: Shade; wall: Shade; roof: [string, string]; flag: string }
const HOME: Theme = {
  stone: ['#E2D3B3', '#BCA985', '#968464'], wall: ['#D6D3CC', '#ABA79F', '#86827A'],
  roof: ['#D8404A', '#A92A35'], flag: '#E8434E',
}
const ENEMY: Theme[] = [
  { stone: ['#B7AC9C', '#928879', '#706859'], wall: ['#A9A49C', '#86817A', '#66625C'], roof: ['#7247A8', '#53307F'], flag: '#8E5BD0' },
  { stone: ['#C2B8A8', '#9C9283', '#7A7164'], wall: ['#B0A89B', '#8C8478', '#6B645A'], roof: ['#2F7F8F', '#215F6C'], flag: '#3BA3B8' },
  { stone: ['#BFAE8E', '#9A8A6C', '#786A51'], wall: ['#AFA594', '#8B8273', '#6A6256'], roof: ['#C77A1E', '#985A12'], flag: '#E89A2E' },
]

// ---------------------------------------------------------------- buildings
type Kind = 'hall' | 'mine' | 'tank' | 'cannon' | 'tower' | 'forge'
interface Spot { k: Kind; gx: number; gy: number; s: number }
const LAYOUT: Spot[] = [
  { k: 'hall', gx: 5, gy: 5, s: 3 },
  { k: 'mine', gx: 2, gy: 2, s: 2 }, { k: 'tank', gx: 9, gy: 2, s: 2 },
  { k: 'tank', gx: 2, gy: 9, s: 2 }, { k: 'mine', gx: 9, gy: 9, s: 2 },
  { k: 'cannon', gx: 5, gy: 2, s: 2 }, { k: 'cannon', gx: 5, gy: 9, s: 2 },
  { k: 'tower', gx: 2, gy: 6, s: 1 }, { k: 'tower', gx: 10, gy: 6, s: 1 },
  { k: 'tower', gx: 7, gy: 9, s: 1 }, { k: 'forge', gx: 8, gy: 4, s: 2 },
  { k: 'cannon', gx: 2, gy: 4, s: 2 },
]
// destruction order: outermost first, town hall last
const DESTROY_ORDER = LAYOUT.map((b, i) => ({ i, dist: Math.hypot(b.gx + b.s / 2 - 6.5, b.gy + b.s / 2 - 6.5) }))
  .sort((a, b) => b.dist - a.dist).map(x => x.i)

const WALLS: P[] = []
for (let a = 1; a <= 11; a++) for (let b = 1; b <= 11; b++) if (a === 1 || a === 11 || b === 1 || b === 11) WALLS.push([a, b])

function Building({ b, t, seed }: { b: Spot; t: Theme; seed: number }) {
  const { gx, gy, s } = b
  const center = iso(gx + s / 2, gy + s / 2)
  const delay = `${(seed % 7) * 0.3}s`
  switch (b.k) {
    case 'hall': {
      const h = 24
      const { C, D } = corners(gx, gy, s, s, 0.12)
      const door = [lerp(D, C, 0.4), lerp(D, C, 0.6)]
      const [ax, ay] = up(center, h + 26)
      return (
        <g>
          <Box gx={gx} gy={gy} w={s} d={s} h={h} shade={t.stone} />
          {/* door + glowing windows on the front faces */}
          <polygon points={pts(door[0], door[1], up(door[1], 11), up(lerp(D, C, 0.5), 14), up(door[0], 11))} fill="#3A2418" />
          {[0.18, 0.82].map(f => (
            <rect key={f} x={lerp(D, C, f)[0] - 2} y={lerp(D, C, f)[1] - 17} width={4} height={5} fill="#FFD45A">
              <animate attributeName="opacity" values="1;.6;1" dur="2.6s" begin={`${f}s`} repeatCount="indefinite" />
            </rect>
          ))}
          <Roof gx={gx} gy={gy} s={s} h={h} rise={26} colors={t.roof} />
          {/* flag */}
          <line x1={ax} y1={ay} x2={ax} y2={ay - 16} stroke="#4A3020" strokeWidth={1.5} />
          <path fill={t.flag} stroke="#2A1810" strokeWidth={0.6}>
            <animate attributeName="d" dur="1.2s" repeatCount="indefinite"
              values={`M${ax} ${ay - 16} q6 -2 12 1 l0 7 q-6 -3 -12 -1z;M${ax} ${ay - 16} q6 2 12 -1 l0 7 q-6 3 -12 1z;M${ax} ${ay - 16} q6 -2 12 1 l0 7 q-6 -3 -12 -1z`} />
          </path>
        </g>
      )
    }
    case 'mine': {
      const h = 8
      const [cx, cy] = up(center, h)
      return (
        <g>
          <Box gx={gx} gy={gy} w={s} d={s} h={h} shade={['#B07A43', '#8A5C2F', '#6D4724']} />
          {[[-7, 0], [6, 1], [0, -3], [-2, 3], [4, -5], [-5, -5], [1, -8]].map(([x, y], i) => (
            <ellipse key={i} cx={cx + x} cy={cy + y} rx={4.2} ry={2.6} fill="#FFCF3A" stroke="#B07D10" strokeWidth={0.8} />
          ))}
          <path d={`M${cx + 7} ${cy - 12} l1.2 3 3 1.2 -3 1.2 -1.2 3 -1.2 -3 -3 -1.2 3 -1.2z`} fill="#FFFBE0">
            <animate attributeName="opacity" values="0;1;0" dur="1.8s" begin={delay} repeatCount="indefinite" />
          </path>
        </g>
      )
    }
    case 'tank': {
      const h = 6
      const [cx, cy] = up(center, h)
      const rx = 11, ry = 5.5, th = 19
      return (
        <g>
          <Box gx={gx} gy={gy} w={s} d={s} h={h} shade={t.stone} />
          <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="#1E8F8A" stroke="#123" strokeWidth={0.7} />
          <rect x={cx - rx} y={cy - th} width={rx * 2} height={th} fill="#2FC6C0" opacity={0.92} />
          <rect x={cx - rx + 2} y={cy - th + 2} width={3} height={th - 4} fill="#C9FFFB" opacity={0.6} />
          <rect x={cx - rx} y={cy - th / 2 - 1} width={rx * 2} height={2.5} fill="#5B5048" />
          <ellipse cx={cx} cy={cy - th} rx={rx} ry={ry} fill="#93F2EC" stroke="#123" strokeWidth={0.7} />
          <line x1={cx - rx} y1={cy} x2={cx - rx} y2={cy - th} stroke="#123" strokeWidth={0.7} />
          <line x1={cx + rx} y1={cy} x2={cx + rx} y2={cy - th} stroke="#123" strokeWidth={0.7} />
          {[-4, 2, 6].map((x, i) => (
            <circle key={i} cx={cx + x} r={1.3} fill="#E8FFFD">
              <animate attributeName="cy" values={`${cy - 2};${cy - th + 2}`} dur={`${1.4 + i * 0.4}s`} begin={`${i * 0.5}s`} repeatCount="indefinite" />
              <animate attributeName="opacity" values="0;1;0" dur={`${1.4 + i * 0.4}s`} begin={`${i * 0.5}s`} repeatCount="indefinite" />
            </circle>
          ))}
        </g>
      )
    }
    case 'cannon': {
      const h = 7
      const [cx, cy] = up(center, h)
      return (
        <g>
          <Box gx={gx} gy={gy} w={s} d={s} h={h} shade={t.stone} />
          <g transform={`translate(${cx} ${cy - 4})`}>
            <g>
              <animateTransform attributeName="transform" type="rotate" values="150;30;150" dur="7s" begin={delay} repeatCount="indefinite" />
              <rect x={0} y={-2.6} width={13} height={5.2} rx={1.5} fill="#3A3A44" stroke="#111" strokeWidth={0.6} />
              <circle r={5.5} fill="#2B2B33" stroke="#111" strokeWidth={0.6} />
              <circle r={1.6} cx={-1.5} cy={-1.5} fill="#6A6A78" />
            </g>
          </g>
        </g>
      )
    }
    case 'tower': {
      const h = 30
      return (
        <g>
          <Box gx={gx} gy={gy} w={s} d={s} h={h} shade={['#C8995E', '#9C7040', '#7A552F']} inset={0.16} />
          <Box gx={gx - 0.08} gy={gy - 0.08} w={s + 0.16} d={s + 0.16} h={h + 3} shade={['#D9AE74', '#A57843', '#835C33']} inset={0.04} />
          <Roof gx={gx - 0.08} gy={gy - 0.08} s={s + 0.16} h={h + 3} rise={13} colors={t.roof} inset={0.0} />
        </g>
      )
    }
    case 'forge': {
      const h = 14
      const { C, D } = corners(gx, gy, s, s, 0.12)
      const [sx, sy] = up(iso(gx + 1.55, gy + 0.55), 34)
      return (
        <g>
          <Box gx={gx} gy={gy} w={s} d={s} h={h} shade={['#C0664A', '#97452F', '#743322']} />
          <polygon points={pts(lerp(D, C, 0.35), lerp(D, C, 0.65), up(lerp(D, C, 0.65), 8), up(lerp(D, C, 0.35), 8))} fill="#FF8A2A">
            <animate attributeName="fill" values="#FF8A2A;#FFC14A;#FF6A1A;#FF8A2A" dur="0.9s" repeatCount="indefinite" />
          </polygon>
          <Box gx={gx + 1.3} gy={gy + 0.3} w={0.5} d={0.5} h={34} shade={['#6E6A66', '#55514D', '#423F3C']} inset={0} />
          {[0, 1, 2].map(i => (
            <circle key={i} cx={sx} r={3} fill="#D8D2CC">
              <animate attributeName="cy" values={`${sy - 2};${sy - 26}`} dur="2.4s" begin={`${i * 0.8}s`} repeatCount="indefinite" />
              <animate attributeName="cx" values={`${sx};${sx + 8}`} dur="2.4s" begin={`${i * 0.8}s`} repeatCount="indefinite" />
              <animate attributeName="r" values="2;6" dur="2.4s" begin={`${i * 0.8}s`} repeatCount="indefinite" />
              <animate attributeName="opacity" values="0.8;0" dur="2.4s" begin={`${i * 0.8}s`} repeatCount="indefinite" />
            </circle>
          ))}
        </g>
      )
    }
  }
}

function Rubble({ b, fresh }: { b: Spot; fresh: boolean }) {
  const [cx, cy] = up(iso(b.gx + b.s / 2, b.gy + b.s / 2), 3)
  return (
    <g>
      <Box gx={b.gx + 0.1} gy={b.gy + 0.1} w={b.s - 0.2} d={b.s - 0.2} h={3} shade={['#8A8079', '#6A615B', '#514A45']} />
      {[[-5, -1], [4, 0], [0, -3], [6, -3]].map(([x, y], i) => <circle key={i} cx={cx + x} cy={cy + y} r={2.2} fill="#5E5650" />)}
      {fresh && (
        <circle cx={cx} r={4} fill="#3B3430">
          <animate attributeName="cy" values={`${cy};${cy - 22}`} dur="2s" repeatCount="indefinite" />
          <animate attributeName="r" values="3;8" dur="2s" repeatCount="indefinite" />
          <animate attributeName="opacity" values=".7;0" dur="2s" repeatCount="indefinite" />
        </circle>
      )}
    </g>
  )
}

// ---------------------------------------------------------------- scenery
function Island() {
  const A = iso(0, 0), B = iso(N, 0), C = iso(N, N), D = iso(0, N)
  const tiles: ReactNode[] = []
  for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) {
    tiles.push(<polygon key={`${x}-${y}`} points={pts(iso(x, y), iso(x + 1, y), iso(x + 1, y + 1), iso(x, y + 1))} fill={(x + y) % 2 ? '#7BC74E' : '#72BE47'} />)
  }
  return (
    <g>
      <polygon points={pts(D, C, up(C, -12), up(D, -12))} fill="#8A5A34" stroke="#3E2615" strokeWidth={1} />
      <polygon points={pts(C, B, up(B, -12), up(C, -12))} fill="#6B4426" stroke="#3E2615" strokeWidth={1} />
      <path d={`M${D[0]} ${D[1] + 5}L${C[0]} ${C[1] + 5}L${B[0]} ${B[1] + 5}`} stroke="#A8744A" strokeWidth={1.2} fill="none" strokeDasharray="3 4" />
      {tiles}
      <polygon points={pts(A, B, C, D)} fill="none" stroke="#4E8E30" strokeWidth={1.5} />
    </g>
  )
}

function Tree({ x, y, s = 1, i = 0 }: { x: number; y: number; s?: number; i?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <ellipse cy={2} rx={9} ry={3.5} fill="#000" opacity={0.18} />
      <rect x={-1.8} y={-8} width={3.6} height={10} fill="#6B4426" />
      <g>
        <animateTransform attributeName="transform" type="rotate" values="-2 0 -6;2 0 -6;-2 0 -6" dur={`${3 + (i % 3)}s`} repeatCount="indefinite" />
        <circle cy={-14} r={8} fill="#2F7D32" stroke="#1D4F20" strokeWidth={0.8} />
        <circle cx={-5} cy={-9} r={6} fill="#3A9140" stroke="#1D4F20" strokeWidth={0.8} />
        <circle cx={5} cy={-9} r={6} fill="#348A3A" stroke="#1D4F20" strokeWidth={0.8} />
        <circle cx={-2} cy={-17} r={2.4} fill="#6FC36F" opacity={0.7} />
      </g>
    </g>
  )
}

const TREES: [number, number, number][] = [[28, 78, 1], [52, 52, 0.85], [116, 38, 0.8], [372, 40, 0.8], [430, 62, 1], [456, 96, 0.9], [452, 232, 1], [458, 176, 0.85], [350, 238, 0.8], [196, 242, 0.75]]

// ---------------------------------------------------------------- meadow life
function seeded(seed: number) { return () => ((seed = (seed * 16807) % 2147483647) / 2147483647) }
const FLOWERS = (() => {
  const r = seeded(7)
  const out: [number, number, string][] = []
  const colors = ['#FFE14D', '#FF8FB1', '#FFFFFF', '#B79CFF', '#FF6B5A']
  while (out.length < 46) {
    const x = r() * W, y = 36 + r() * (H - 40)
    const onIsland = Math.abs(x - OX) / (N * TW / 2) + Math.abs(y - (OY + N * TH / 2)) / (N * TH / 2) < 1.15
    const nearCamp = Math.hypot(x - 66, (y - 204) * 2) < 62
    const nearPond = Math.hypot(x - 398, (y - 196) * 2) < 40
    if (!onIsland && !nearCamp && !nearPond) out.push([x, y, colors[out.length % colors.length]])
  }
  return out
})()

function Pond() {
  return (
    <g transform="translate(398 196)">
      <ellipse rx={32} ry={13} fill="#7A5A3A" />
      <ellipse rx={29} ry={11} fill="#3C8FC9" />
      <ellipse rx={16} ry={4} cx={-4} cy={-2} fill="none" stroke="#BFE6FF" strokeWidth={1}>
        <animate attributeName="rx" values="8;18;8" dur="3.2s" repeatCount="indefinite" />
        <animate attributeName="opacity" values=".9;.2;.9" dur="3.2s" repeatCount="indefinite" />
      </ellipse>
      <ellipse cx={12} cy={3} rx={5} ry={2.2} fill="#4CAF50" stroke="#2E7D32" strokeWidth={0.6} />
      <path d="M-30 -2q-2 -12 1 -16M-27 0q1 -10 4 -13M27 -3q2 -10 -1 -14" stroke="#2E7D32" strokeWidth={1.4} fill="none" />
      <ellipse cx={-29} cy={-17} rx={1.4} ry={3} fill="#7A4A2A" />
    </g>
  )
}

function Chicken({ x, y, dx, dur, delay }: { x: number; y: number; dx: number; dur: number; delay: number }) {
  return (
    <g>
      <animateTransform attributeName="transform" type="translate" values={`${x} ${y};${x + dx} ${y};${x} ${y}`} dur={`${dur}s`} begin={`${delay}s`} repeatCount="indefinite" />
      <g>
        <animateTransform attributeName="transform" type="scale" values="1 1;-1 1" calcMode="discrete" dur={`${dur}s`} begin={`${delay}s`} repeatCount="indefinite" />
        <ellipse cy={1} rx={4} ry={1.3} fill="#000" opacity={0.2} />
        <g>
          <animateTransform attributeName="transform" type="rotate" values="0;0;24;0;0" dur="1.6s" begin={`${delay}s`} repeatCount="indefinite" />
          <ellipse cx={0} cy={-3.5} rx={4.2} ry={3.2} fill="#FFFFFF" stroke="#8A8A8A" strokeWidth={0.5} />
          <circle cx={3.6} cy={-6.5} r={2.1} fill="#FFFFFF" stroke="#8A8A8A" strokeWidth={0.5} />
          <path d="M3 -8.8l.8 -1.4.8 1.2.8 -1z" fill="#E8301F" />
          <path d="M5.6 -6.6l1.8 .5 -1.8 .5z" fill="#F5A623" />
          <circle cx={4.1} cy={-6.9} r={0.45} fill="#111" />
        </g>
        <path d="M-1 -.5v1.6M1 -.5v1.6" stroke="#F5A623" strokeWidth={0.7} />
      </g>
    </g>
  )
}

function Sheep({ x, y, dx, dur }: { x: number; y: number; dx: number; dur: number }) {
  return (
    <g>
      <animateTransform attributeName="transform" type="translate" values={`${x} ${y};${x + dx} ${y};${x} ${y}`} dur={`${dur}s`} repeatCount="indefinite" />
      <g>
        <animateTransform attributeName="transform" type="scale" values="1 1;-1 1" calcMode="discrete" dur={`${dur}s`} repeatCount="indefinite" />
        <ellipse cy={1.5} rx={7} ry={1.8} fill="#000" opacity={0.2} />
        <path d="M-4 -1v3M-1 -1v3M2 -1v3M4.5 -1v3" stroke="#3A3030" strokeWidth={1.1} />
        <g>
          <animateTransform attributeName="transform" type="translate" values="0 0;0 -0.8;0 0" dur="0.6s" repeatCount="indefinite" />
          {[[-4, -4], [0, -5.5], [4, -4], [-2, -2], [2, -2]].map(([cx, cy], i) => <circle key={i} cx={cx} cy={cy} r={3.2} fill="#F7F4EE" stroke="#BDB6AA" strokeWidth={0.4} />)}
          <ellipse cx={7} cy={-4.5} rx={2.4} ry={2} fill="#3A3030" />
          <circle cx={7.8} cy={-5} r={0.45} fill="#FFF" />
        </g>
      </g>
    </g>
  )
}

function Meadow() {
  return (
    <g>
      {FLOWERS.map(([x, y, c], i) => (
        <g key={i}><circle cx={x} cy={y} r={1.5} fill={c} /><circle cx={x} cy={y} r={0.55} fill="#FFB300" /></g>
      ))}
      <Pond />
      <Sheep x={292} y={38} dx={56} dur={16} />
      <Sheep x={446} y={128} dx={-22} dur={11} />
      <Chicken x={128} y={222} dx={22} dur={7} delay={0} />
      <Chicken x={164} y={232} dx={-18} dur={9} delay={1.3} />
      {/* butterfly */}
      <g>
        <animateMotion dur="14s" repeatCount="indefinite" path="M30 150 C 80 110, 120 170, 170 130 S 260 236, 330 226 S 440 150, 470 140 S 300 10, 30 150" />
        <g>
          <animateTransform attributeName="transform" type="scale" values="1 1;0.2 1;1 1" dur="0.25s" repeatCount="indefinite" />
          <path d="M0 0l-3 -3 -1 3zM0 0l3 -3 1 3z" fill="#FFB0D0" stroke="#B0306A" strokeWidth={0.4} />
        </g>
      </g>
    </g>
  )
}

function Soldier({ x, y, color = '#2F6FD6', bob = 0 }: { x: number; y: number; color?: string; bob?: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <ellipse cy={1} rx={3.4} ry={1.3} fill="#000" opacity={0.25} />
      <g>
        <animateTransform attributeName="transform" type="translate" values="0 0;0 -1.4;0 0" dur="0.9s" begin={`${bob}s`} repeatCount="indefinite" />
        <rect x={-2.6} y={-6} width={5.2} height={6} rx={1.5} fill={color} stroke="#14213D" strokeWidth={0.5} />
        <circle cy={-8} r={2.6} fill="#F2C9A0" stroke="#5A3A20" strokeWidth={0.4} />
        <path d="M-2.8 -8.6a2.8 2.8 0 0 1 5.6 0z" fill="#B8C0CC" stroke="#4A5260" strokeWidth={0.4} />
        <line x1={3.2} y1={-6} x2={5.4} y2={-11} stroke="#D9DDE3" strokeWidth={1} />
      </g>
    </g>
  )
}

function ArmyCamp({ ready }: { ready: boolean }) {
  const n = ready ? 10 : 4
  return (
    <g transform="translate(66 204)">
      <ellipse rx={50} ry={22} fill="#C9A46A" stroke="#7E5E34" strokeWidth={2} />
      <ellipse rx={50} ry={22} fill="none" stroke="#E2C48E" strokeWidth={1} strokeDasharray="2 3" transform="scale(.86)" />
      {/* campfire */}
      <g transform="translate(0 -2)">
        <path d="M-6 3l12 -3M-6 0l12 3" stroke="#6B4426" strokeWidth={2} />
        <path d="M-3 0q3 -9 3 -10q3 5 3 10z" fill="#FF8A2A">
          <animate attributeName="d" values="M-3 0q3 -9 3 -10q3 5 3 10z;M-3 0q2 -7 4 -9q2 5 2 9z;M-3 0q3 -9 3 -10q3 5 3 10z" dur="0.6s" repeatCount="indefinite" />
        </path>
        <path d="M-1.5 0q1.5 -5 1.5 -6q1.5 3 1.5 6z" fill="#FFE07A" />
      </g>
      {Array.from({ length: n }, (_, i) => {
        const a = (i / n) * Math.PI * 2
        return (
          <g key={i} opacity={ready ? 1 : 0.9}>
            <Soldier x={Math.cos(a) * 32} y={Math.sin(a) * 12 + 4} bob={i * 0.13} />
            {!ready && <animate attributeName="opacity" values="0.25;1;0.25" dur="1.2s" begin={`${i * 0.2}s`} repeatCount="indefinite" />}
          </g>
        )
      })}
    </g>
  )
}

function Base({ theme, progress = 0, mirror = false, seed = 0 }: { theme: Theme; progress?: number; mirror?: boolean; seed?: number }) {
  const destroyed = new Set(DESTROY_ORDER.slice(0, Math.round((progress / 100) * LAYOUT.length)))
  const lastGone = DESTROY_ORDER[Math.round((progress / 100) * LAYOUT.length) - 1]
  type Item = { depth: number; node: ReactNode }
  const items: Item[] = WALLS.map(([a, b]) => ({
    depth: a + b + 2,
    node: <Box key={`w${a}-${b}`} gx={a} gy={b} w={1} d={1} h={7} shade={theme.wall} inset={0.16} />,
  }))
  LAYOUT.forEach((raw, i) => {
    const b = mirror ? { ...raw, gx: raw.gy, gy: raw.gx } : raw
    items.push({
      depth: b.gx + b.gy + 2 * b.s,
      node: destroyed.has(i)
        ? <Rubble key={`b${i}`} b={b} fresh={i === lastGone || progress < 100} />
        : <Building key={`b${i}`} b={b} t={theme} seed={seed + i} />,
    })
  })
  items.sort((a, b) => a.depth - b.depth)
  return <g>{items.map(it => it.node)}</g>
}

// ---------------------------------------------------------------- HUD bits
function Icon({ kind, x, y }: { kind: 'gold' | 'elixir' | 'dark' | 'gem' | 'trophy'; x: number; y: number }) {
  switch (kind) {
    case 'gold': return <g><circle cx={x} cy={y} r={5.5} fill="#FFCF3A" stroke="#A8740E" strokeWidth={1} /><circle cx={x} cy={y} r={3} fill="none" stroke="#E0A82A" strokeWidth={1} /></g>
    case 'elixir': return <path d={`M${x} ${y - 6}q5 6 5 8.5a5 5 0 0 1 -10 0q0 -2.5 5 -8.5z`} fill="#2FC6C0" stroke="#11605C" strokeWidth={1} />
    case 'dark': return <path d={`M${x} ${y - 6}q5 6 5 8.5a5 5 0 0 1 -10 0q0 -2.5 5 -8.5z`} fill="#4A3A63" stroke="#1E1530" strokeWidth={1} />
    case 'gem': return <path d={`M${x - 5} ${y - 2}l3 -3.5h4l3 3.5 -5 6.5z`} fill="#5BE37A" stroke="#1E7A36" strokeWidth={1} />
    case 'trophy': return <path d={`M${x - 4} ${y - 5}h8v3a4 4 0 0 1 -8 0zM${x - 1.2} ${y + 2}h2.4v2h2v1.8h-6.4v-1.8h2z`} fill="#FFCF3A" stroke="#A8740E" strokeWidth={0.8} />
  }
}

function Chip({ x, y, text, w = 118, ink = '#FFFFFF', icon, accent = '#C8323C' }: { x: number; y: number; text: string; w?: number; ink?: string; icon?: Parameters<typeof Icon>[0]['kind']; accent?: string }) {
  return (
    <g>
      <rect x={x} y={y} width={w} height={22} rx={6} fill="#120608" opacity={0.82} stroke={accent} strokeWidth={1} />
      {icon && <Icon kind={icon} x={x + 13} y={y + 11} />}
      <text x={x + (icon ? 24 : 9)} y={y + 11.5} dominantBaseline="central" fontSize={11} fontWeight={600} fontFamily={icon ? MONO : SANS} fill={ink}>{text}</text>
    </g>
  )
}

function Star({ cx, cy, on, delay }: { cx: number; cy: number; on: boolean; delay: number }) {
  const p = Array.from({ length: 10 }, (_, i) => {
    const r = i % 2 ? 9 : 21
    const a = (Math.PI / 5) * i - Math.PI / 2
    return `${(r * Math.cos(a)).toFixed(1)},${(r * Math.sin(a)).toFixed(1)}`
  }).join(' ')
  return (
    <g transform={`translate(${cx} ${cy})`}>
      <polygon points={p} fill={on ? '#FFCF3A' : '#3A2A2C'} stroke={on ? '#A8740E' : '#5A4448'} strokeWidth={2}>
        {on && <animateTransform attributeName="transform" type="scale" values="0;1.25;1" dur="0.5s" begin={`${delay}s`} fill="freeze" />}
      </polygon>
    </g>
  )
}

function hash(s: string | null | undefined) {
  let h = 0
  for (const c of s ?? '') h = (h * 31 + c.charCodeAt(0)) >>> 0
  return h
}

// march paths for the battle: deploy point outside the walls -> a spot inside
const MARCH: [P, P][] = [
  [iso(0.2, 4), iso(4.5, 5.5)], [iso(0.2, 8), iso(5, 8)], [iso(4, 0.2), iso(6, 4.5)], [iso(9, 0.2), iso(8, 5)],
  [iso(12.8, 6), iso(8.5, 7)], [iso(6, 12.8), iso(6.5, 8.5)], [iso(10, 12.8), iso(8, 8.5)], [iso(12.8, 10), iso(9, 8)],
]

// ---------------------------------------------------------------- screen
export default function GameScreen({ sim }: { sim: SimulatorSnapshot }) {
  const scene = sim.state
  const overlay = sim.display_state
  const loot = sim.loot
  const res = sim.battle_result
  const h = hash(sim.battle_id ?? loot?.base_id)
  const enemy = ENEMY[h % ENEMY.length]
  const mirror = h % 2 === 1
  const atHome = scene === 'HOME' || scene === 'ARMY_READY'

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block w-full" role="img" aria-label={`Simulator screen: ${overlay}`}>
      <defs>
        <pattern id="gs-meadow" width="18" height="18" patternUnits="userSpaceOnUse">
          <rect width="18" height="18" fill="#4E9636" />
          <path d="M3 13l1.5 -4M5 13l-1 -3M12 6l1 -3.5M14 6l-1.2 -3" stroke="#3F7F2B" strokeWidth={1} />
        </pattern>
        <radialGradient id="gs-vignette" cx="50%" cy="50%" r="70%">
          <stop offset="60%" stopColor="#000" stopOpacity={0} />
          <stop offset="100%" stopColor="#000" stopOpacity={0.45} />
        </radialGradient>
      </defs>
      <rect width={W} height={H} fill="url(#gs-meadow)" />
      {/* dirt path from the camp to the island */}
      {atHome && <path d={`M100 196 Q ${iso(1, 10)[0] - 20} ${iso(1, 10)[1] + 40} ${iso(0, 10)[0]} ${iso(0, 10)[1] + 6}`} stroke="#B48A55" strokeWidth={7} fill="none" strokeLinecap="round" opacity={0.85} />}
      <Meadow />
      {TREES.map(([x, y, s], i) => <Tree key={i} x={x} y={y} s={s} i={i} />)}
      <Island />

      {/* ---------- scenes ---------- */}
      {atHome && (
        <g>
          <Base theme={HOME} seed={1} />
          <ArmyCamp ready={sim.army_ready} />
          {/* cloud shadows drifting over the village */}
          {[0, 1].map(i => (
            <ellipse key={i} cy={80 + i * 90} rx={60} ry={20} fill="#000" opacity={0.08}>
              <animate attributeName="cx" values={`${-80 - i * 120};${W + 80}`} dur={`${18 + i * 6}s`} repeatCount="indefinite" />
            </ellipse>
          ))}
          <Chip x={10} y={10} text="Your village" w={92} />
          <Chip x={W - 132} y={10} w={122} text={sim.army_ready ? 'Army ready ✓' : 'Training army…'}
            ink={sim.army_ready ? '#7BE495' : '#FFD45A'} accent={sim.army_ready ? '#3FA35B' : '#C98A12'} />
        </g>
      )}

      {(scene === 'SEARCHING' || scene === 'MATCH_FOUND') && (
        <g>
          <Base theme={enemy} mirror={mirror} seed={h} />
          {loot && <>
            <Chip x={10} y={10} icon="gold" text={compactNumber(loot.gold)} w={96} />
            <Chip x={10} y={36} icon="elixir" text={compactNumber(loot.elixir)} w={96} />
            <Chip x={10} y={62} icon="dark" text={compactNumber(loot.dark_elixir)} w={96} />
            <Chip x={W - 150} y={10} w={140} text={`Total ${compactNumber(loot.total)}`}
              ink={loot.total >= 800000 ? '#7BE495' : '#FFD45A'} accent={loot.total >= 800000 ? '#3FA35B' : '#C98A12'} />
            <Chip x={W - 150} y={36} w={140} text={loot.base_id} />
          </>}
          {/* search clouds sweeping across */}
          {scene === 'SEARCHING' && (
            <g opacity={0.92}>
              {[0, 1, 2].map(i => (
                <g key={i}>
                  <animateTransform attributeName="transform" type="translate" values={`${-260 + i * 50} 0;${W + 140} 0`} dur={`${2.8 + i * 0.6}s`} repeatCount="indefinite" />
                  <g transform={`translate(0 ${H - 50 - i * 70})`} fill="#F4F1EC">
                    <ellipse rx={60} ry={22} /><ellipse cx={-40} cy={6} rx={36} ry={16} /><ellipse cx={42} cy={4} rx={40} ry={18} /><ellipse cx={8} cy={-14} rx={34} ry={18} />
                  </g>
                </g>
              ))}
            </g>
          )}
        </g>
      )}

      {scene === 'BATTLE_ACTIVE' && (
        <g>
          <Base theme={enemy} mirror={mirror} seed={h} progress={sim.battle_progress} />
          {/* deploy markers + marching soldiers */}
          {MARCH.map(([from, to], i) => (
            <g key={i}>
              <circle cx={from[0]} cy={from[1]} r={5} fill="none" stroke="#FFD45A" strokeWidth={1.5}>
                <animate attributeName="r" values="3;8;3" dur="1.6s" begin={`${i * 0.2}s`} repeatCount="indefinite" />
              </circle>
              <g>
                <animateTransform attributeName="transform" type="translate"
                  values={`${from[0]} ${from[1]};${to[0]} ${to[1]};${to[0]} ${to[1]}`} keyTimes="0;0.7;1"
                  dur={`${2.6 + (i % 4) * 0.4}s`} begin={`${i * 0.25}s`} repeatCount="indefinite" />
                <Soldier x={0} y={0} color={i % 3 === 0 ? '#C8323C' : '#2F6FD6'} bob={i * 0.1} />
              </g>
            </g>
          ))}
          {/* explosions */}
          {[iso(4.5, 4.5), iso(8, 6), iso(6, 8.5), iso(7, 3.5), iso(3.5, 7.5)].map(([x, y], i) => (
            <g key={i}>
              <circle cx={x} cy={y - 8} r={4} fill="#FFD23F">
                <animate attributeName="r" values="2;15;2" dur="1.4s" begin={`${i * 0.45}s`} repeatCount="indefinite" />
                <animate attributeName="opacity" values="0;0.9;0" dur="1.4s" begin={`${i * 0.45}s`} repeatCount="indefinite" />
              </circle>
              <circle cx={x} cy={y - 8} r={2} fill="#FF5A1A">
                <animate attributeName="r" values="1;8;1" dur="1.4s" begin={`${i * 0.45}s`} repeatCount="indefinite" />
                <animate attributeName="opacity" values="0;1;0" dur="1.4s" begin={`${i * 0.45}s`} repeatCount="indefinite" />
              </circle>
            </g>
          ))}
          <Chip x={10} y={10} w={150} text={sim.battle_id ?? 'battle'} />
          <g transform={`translate(${W - 190} 10)`}>
            <rect width={180} height={22} rx={6} fill="#120608" opacity={0.85} stroke="#C8323C" />
            <rect x={4} y={4} width={(172 * sim.battle_progress) / 100} height={14} rx={4} fill="#E8434E" />
            <text x={90} y={11.5} textAnchor="middle" dominantBaseline="central" fontSize={10.5} fontWeight={700} fontFamily={SANS} fill="#FFFFFF">{sim.battle_progress}% destroyed</text>
          </g>
        </g>
      )}

      {(scene === 'BATTLE_ENDED' || scene === 'RESULTS') && (
        <g>
          <Base theme={enemy} mirror={mirror} seed={h} progress={res?.destruction ?? 100} />
          <rect width={W} height={H} fill="#0D0507" opacity={0.45} />
          {res?.victory && [70, 120, 360, 410, 150, 330].map((x, i) => (
            <g key={i}>
              <animateTransform attributeName="transform" type="translate" values={`${x} -12;${x} ${H + 12}`} dur={`${1.6 + (i % 3) * 0.4}s`} begin={`${i * 0.25}s`} repeatCount="indefinite" />
              <Icon kind="gold" x={0} y={0} />
            </g>
          ))}
          <rect x={W / 2 - 150} y={44} width={300} height={160} rx={12} fill="#140709" stroke="#C8323C" strokeWidth={2} />
          <text x={W / 2} y={70} textAnchor="middle" dominantBaseline="central" fontSize={22} fontWeight={400}
            fontFamily={BRUSH} fill={res?.victory ? '#7BE495' : '#FF6B76'}>{res?.victory ? 'Victory!' : 'Defeat'}</text>
          {[0, 1, 2].map(i => <Star key={i} cx={W / 2 - 56 + i * 56} cy={i === 1 ? 106 : 114} on={!!res && i < res.stars} delay={0.2 + i * 0.35} />)}
          <text x={W / 2} y={152} textAnchor="middle" fontSize={12.5} fontFamily={SANS} fill="#F4E9EA">{res?.destruction ?? 0}% destruction</text>
          <g fontFamily={MONO} fontSize={11.5} fill="#FFD45A">
            <Icon kind="gold" x={W / 2 - 92} y={176} />
            <text x={W / 2 - 82} y={180}>+{compactNumber(res?.loot_gained.gold)}</text>
            <Icon kind="elixir" x={W / 2 + 20} y={176} />
            <text x={W / 2 + 30} y={180} fill="#8FF2EC">+{compactNumber(res?.loot_gained.elixir)}</text>
          </g>
        </g>
      )}

      <rect width={W} height={H} fill="url(#gs-vignette)" pointerEvents="none" />

      {/* ---------- overlays: what RaidOS can see right now ---------- */}
      {overlay === 'CONNECTION_LOST' && (
        <g>
          <rect width={W} height={H} fill="#0D0507" opacity={0.74} />
          <g transform={`translate(${W / 2} ${H / 2 - 20})`} stroke="#FFE6EA" strokeWidth={4} fill="none" strokeLinecap="round">
            <path d="M-36 -6a52 52 0 0 1 72 0" /><path d="M-22 8a32 32 0 0 1 44 0" /><circle cy={22} r={3} fill="#FFE6EA" />
            <path d="M-40 -26L40 34" stroke="#E8434E" strokeWidth={5} />
          </g>
          <text x={W / 2} y={H / 2 + 38} textAnchor="middle" fontSize={15} fontWeight={700} fontFamily={SANS} fill="#FFFFFF">Connection lost</text>
          <text x={W / 2} y={H / 2 + 58} textAnchor="middle" fontSize={11.5} fontFamily={SANS} fill="#F4E9EA">RaidOS stopped acting and saved its journal</text>
        </g>
      )}
      {overlay === 'RECONNECTING' && (
        <g>
          <rect width={W} height={H} fill="#0D0507" opacity={0.5} />
          <circle cx={W / 2} cy={H / 2 - 22} r={12} fill="none" stroke="#FFFFFF" strokeWidth={3} strokeDasharray="50 26">
            <animateTransform attributeName="transform" type="rotate" values={`0 ${W / 2} ${H / 2 - 22};360 ${W / 2} ${H / 2 - 22}`} dur="1s" repeatCount="indefinite" />
          </circle>
          <text x={W / 2} y={H / 2 + 14} textAnchor="middle" fontSize={14} fontWeight={700} fontFamily={SANS} fill="#FFFFFF">Reconnecting… checking the real battle state</text>
        </g>
      )}
      {overlay === 'SESSION_UNKNOWN' && (
        <g>
          <rect width={W} height={H} fill="#0D0507" opacity={0.62} />
          <text x={W / 2} y={H / 2 - 10} textAnchor="middle" dominantBaseline="central" fontSize={64} fontWeight={800} fontFamily={SANS} fill="#FFCF3A">?</text>
          <text x={W / 2} y={H / 2 + 44} textAnchor="middle" fontSize={13} fontWeight={600} fontFamily={SANS} fill="#FFFFFF">Server cannot confirm the battle state</text>
        </g>
      )}
      {overlay === 'SERVER_MAINTENANCE' && (
        <g>
          <rect width={W} height={H} fill="#0D0507" opacity={0.58} />
          <g transform={`translate(${W / 2} ${H / 2 - 22})`}>
            <path d="M-26 22 L0 -26 L26 22 Z" fill="#FFCF3A" stroke="#120608" strokeWidth={3} strokeLinejoin="round" />
            <rect x={-26} y={4} width={52} height={7} fill="#FFFFFF" />
            <g>
              <path d="M34 -6 l16 -16 m-4 -4 a7 7 0 1 0 8 8" stroke="#FFFFFF" strokeWidth={4} fill="none" strokeLinecap="round" />
              <animateTransform attributeName="transform" type="rotate" values="0 42 -14;-25 42 -14;0 42 -14" dur="1s" repeatCount="indefinite" />
            </g>
          </g>
          <text x={W / 2} y={H / 2 + 30} textAnchor="middle" fontSize={15} fontWeight={700} fontFamily={SANS} fill="#FFFFFF">Server maintenance</text>
          <text x={W / 2} y={H / 2 + 50} textAnchor="middle" fontSize={11.5} fontFamily={SANS} fill="#F4E9EA">RaidOS waits a bit longer each try and resumes by itself</text>
        </g>
      )}
      {overlay === 'GAME_CRASHED' && (
        <g>
          <rect width={W} height={H} fill="#0D0507" opacity={0.75} />
          <g transform={`translate(${W / 2} ${H / 2 - 30})`}>
            <rect x={-18} y={-26} width={36} height={52} rx={6} fill="#2A1A1C" stroke="#F4E9EA" strokeWidth={2.5} />
            <path d="M-4 -26 l6 14 -8 8 10 12 -4 18" stroke="#E8434E" strokeWidth={2.5} fill="none" />
          </g>
          <text x={W / 2} y={H / 2 + 22} textAnchor="middle" fontSize={15} fontWeight={700} fontFamily={SANS} fill="#FFFFFF">Game app crashed</text>
          <text x={W / 2} y={H / 2 + 42} textAnchor="middle" fontSize={11.5} fontFamily={SANS} fill="#F4E9EA">RaidOS restarts it, then checks what really happened</text>
        </g>
      )}
      {overlay === 'GAME_FROZEN' && (
        <g>
          <rect width={W} height={H} fill="#9FD8FF" opacity={0.42} />
          <rect width={W} height={H} fill="#0D0507" opacity={0.35} />
          <g transform={`translate(${W / 2} ${H / 2 - 26})`} stroke="#FFFFFF" strokeWidth={3} strokeLinecap="round">
            {[0, 60, 120].map(a => <line key={a} x1={0} y1={-20} x2={0} y2={20} transform={`rotate(${a})`} />)}
          </g>
          <text x={W / 2} y={H / 2 + 20} textAnchor="middle" fontSize={15} fontWeight={700} fontFamily={SANS} fill="#FFFFFF">Game app frozen</text>
          <text x={W / 2} y={H / 2 + 40} textAnchor="middle" fontSize={11.5} fontFamily={SANS} fill="#FFFFFF">Force-close and restart; nothing is sent meanwhile</text>
        </g>
      )}
      {overlay === 'UNEXPECTED_POPUP' && (
        <g>
          <rect width={W} height={H} fill="#0D0507" opacity={0.4} />
          <rect x={W / 2 - 140} y={H / 2 - 50} width={280} height={100} rx={12} fill="#140709" stroke="#FFCF3A" strokeWidth={2} />
          <Icon kind="gem" x={W / 2 - 62} y={H / 2 - 22} />
          <text x={W / 2} y={H / 2 - 18} textAnchor="middle" fontSize={13} fontWeight={700} fontFamily={SANS} fill="#FFCF3A">Special offer!</text>
          <text x={W / 2} y={H / 2 + 4} textAnchor="middle" fontSize={11.5} fontFamily={SANS} fill="#F4E9EA">{(sim.popup ?? '').slice(0, 42)}</text>
          <rect x={W / 2 - 28} y={H / 2 + 18} width={56} height={22} rx={5} fill="#C8323C" />
          <text x={W / 2} y={H / 2 + 29} textAnchor="middle" dominantBaseline="central" fontSize={11} fontFamily={SANS} fill="#FFFFFF">Close ✕</text>
        </g>
      )}
    </svg>
  )
}
