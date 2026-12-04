// Illustrated, animated view of the mock simulator ("game screen").
// Pure SVG: the scene comes from the simulator's real state (sim.state) and
// overlays come from what RaidOS can currently see (sim.display_state).
import type { SimulatorSnapshot } from '../types'
import { compactNumber } from '../utils/format'

const W = 480
const H = 250

// Building layout inside the base diamond (unrotated square coordinates).
const BUILDINGS: [number, number, string][] = [
  [-16, -16, '#A63D2F'], // town hall
  [-74, -74, '#D9A441'], [52, -74, '#D9A441'], [-74, 52, '#9B6BB0'], [52, 52, '#D9A441'],
  [-40, 18, '#5B4A3A'], [18, -40, '#5B4A3A'], [-40, -48, '#7E6A55'], [26, 22, '#7E6A55'],
  [-72, -10, '#C9A86A'], [56, -8, '#C9A86A'], [-8, 58, '#C9A86A'], [-8, -76, '#C9A86A'],
]

function Base({ progress = 0, village = false }: { progress?: number; village?: boolean }) {
  const destroyed = Math.round((progress / 100) * BUILDINGS.length)
  return (
    <g transform={`translate(${W / 2} ${H / 2 + 6}) scale(1 0.56) rotate(45)`}>
      <rect x={-100} y={-100} width={200} height={200} fill={village ? '#C5B48C' : '#B9A57E'} stroke="#6E5E45" strokeWidth={6} rx={4} />
      <rect x={-60} y={-60} width={120} height={120} fill="none" stroke="#6E5E45" strokeWidth={4} />
      {BUILDINGS.map(([x, y, color], i) => {
        const big = i === 0
        const s = big ? 32 : 20
        // destroy outer buildings first, town hall last
        const order = BUILDINGS.length - 1 - i
        const gone = order < destroyed
        return gone
          ? <g key={i} opacity={0.75}><rect x={x} y={y} width={s} height={s} fill="#8A8178" /><path d={`M${x} ${y}l${s} ${s}M${x + s} ${y}l${-s} ${s}`} stroke="#5C544C" strokeWidth={2} /></g>
          : <rect key={i} x={x} y={y} width={s} height={s} fill={color} stroke="#4A3F33" strokeWidth={1.5} rx={2} />
      })}
    </g>
  )
}

function Troops() {
  // troops march from the deploy points towards the core
  const starts: [number, number][] = [[78, 128], [92, 104], [402, 128], [388, 152], [240, 40], [222, 214]]
  return (
    <g>
      {starts.map(([x, y], i) => (
        <circle key={i} r={4} fill="#2B2622" stroke="#FBF8F2" strokeWidth={1}>
          <animate attributeName="cx" values={`${x};${W / 2 + (i % 2 ? 14 : -14)};${x}`} dur={`${2.4 + i * 0.3}s`} repeatCount="indefinite" />
          <animate attributeName="cy" values={`${y};${H / 2 + 6 + (i % 3 - 1) * 10};${y}`} dur={`${2.4 + i * 0.3}s`} repeatCount="indefinite" />
        </circle>
      ))}
      {[[78, 128], [402, 128], [240, 40]].map(([x, y], i) => (
        <circle key={`d${i}`} cx={x} cy={y} r={7} fill="#C65D3B" stroke="#FBF8F2" strokeWidth={1.5} />
      ))}
    </g>
  )
}

function Chip({ x, y, text, w = 118, tone = '#FBF8F2', ink = '#2B2622' }: { x: number; y: number; text: string; w?: number; tone?: string; ink?: string }) {
  return (
    <g>
      <rect x={x} y={y} width={w} height={22} rx={5} fill={tone} opacity={0.94} />
      <text x={x + 8} y={y + 11} dominantBaseline="central" fontSize={11} fontFamily='"JetBrains Mono", monospace' fill={ink}>{text}</text>
    </g>
  )
}

function Star({ cx, cy, on }: { cx: number; cy: number; on: boolean }) {
  const pts = Array.from({ length: 10 }, (_, i) => {
    const r = i % 2 ? 11 : 26
    const a = (Math.PI / 5) * i - Math.PI / 2
    return `${cx + r * Math.cos(a)},${cy + r * Math.sin(a)}`
  }).join(' ')
  return <polygon points={pts} fill={on ? '#D9A441' : '#5C544C'} stroke={on ? '#8A6418' : '#3A342E'} strokeWidth={2} />
}

export default function GameScreen({ sim }: { sim: SimulatorSnapshot }) {
  const scene = sim.state
  const overlay = sim.display_state
  const loot = sim.loot
  const res = sim.battle_result

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block w-full rounded-md" role="img" aria-label={`Simulator screen: ${overlay}`}>
      <defs>
        <pattern id="gs-grass" width="16" height="16" patternUnits="userSpaceOnUse">
          <rect width="16" height="16" fill="#8FA66B" /><path d="M3 12l2-4M10 6l1-3" stroke="#7E965C" strokeWidth={1} />
        </pattern>
      </defs>
      <rect width={W} height={H} fill="url(#gs-grass)" />

      {/* ---------- scenes ---------- */}
      {(scene === 'HOME' || scene === 'ARMY_READY') && (
        <g>
          <Base village />
          {/* army camp */}
          <g transform="translate(70 196)">
            <ellipse rx={46} ry={20} fill="#B9A57E" stroke="#6E5E45" strokeWidth={3} />
            {Array.from({ length: sim.army_ready ? 12 : 4 }, (_, i) => (
              <circle key={i} cx={-30 + (i % 6) * 12} cy={-6 + Math.floor(i / 6) * 12} r={3.5} fill="#2B2622">
                {!sim.army_ready && <animate attributeName="opacity" values="0.2;1;0.2" dur="1.2s" begin={`${i * 0.15}s`} repeatCount="indefinite" />}
              </circle>
            ))}
          </g>
          <Chip x={10} y={10} text="Your village" w={104} />
          <Chip x={W - 150} y={10} w={140} text={sim.army_ready ? 'Army ready ✓' : 'Training army…'} tone={sim.army_ready ? '#EBF3E4' : '#FDF4DF'} ink={sim.army_ready ? '#496636' : '#8A6418'} />
        </g>
      )}

      {(scene === 'SEARCHING' || scene === 'MATCH_FOUND') && (
        <g>
          <Base />
          {loot && <>
            <Chip x={10} y={10} text={`Gold   ${compactNumber(loot.gold)}`} />
            <Chip x={10} y={36} text={`Elixir ${compactNumber(loot.elixir)}`} />
            <Chip x={10} y={62} text={`Dark   ${compactNumber(loot.dark_elixir)}`} />
            <Chip x={W - 166} y={10} w={156} text={`Total ${compactNumber(loot.total)}`}
              tone={loot.total >= 800000 ? '#EBF3E4' : '#FDF4DF'} ink={loot.total >= 800000 ? '#496636' : '#8A6418'} />
            <Chip x={W - 166} y={36} w={156} text={loot.base_id} />
          </>}
          {/* search clouds drifting across */}
          <g opacity={0.85}>
            {[0, 1, 2].map(i => (
              <g key={i}>
                <ellipse cy={H - 40 - i * 60} rx={70} ry={26} fill="#F6F1E7">
                  <animate attributeName="cx" values={`${-120 + i * 40};${W + 120}`} dur={`${5 + i}s`} repeatCount="indefinite" />
                </ellipse>
              </g>
            ))}
          </g>
        </g>
      )}

      {scene === 'BATTLE_ACTIVE' && (
        <g>
          <Base progress={sim.battle_progress} />
          <Troops />
          {/* explosions on the base */}
          {[[200, 112, 0], [280, 140, 0.5], [236, 160, 1.1], [258, 96, 1.6]].map(([x, y, d], i) => (
            <g key={i}>
              <circle cx={x} cy={y} r={4} fill="#F0C85A">
                <animate attributeName="r" values="2;16;2" dur="1.4s" begin={`${d}s`} repeatCount="indefinite" />
                <animate attributeName="opacity" values="0;0.9;0" dur="1.4s" begin={`${d}s`} repeatCount="indefinite" />
              </circle>
              <circle cx={x} cy={y} r={2} fill="#C65D3B">
                <animate attributeName="r" values="1;8;1" dur="1.4s" begin={`${d}s`} repeatCount="indefinite" />
                <animate attributeName="opacity" values="0;1;0" dur="1.4s" begin={`${d}s`} repeatCount="indefinite" />
              </circle>
            </g>
          ))}
          <Chip x={10} y={10} w={150} text={sim.battle_id ?? 'battle'} />
          <g transform={`translate(${W - 190} 12)`}>
            <rect width={180} height={20} rx={5} fill="#FBF8F2" opacity={0.94} />
            <rect x={4} y={4} width={(172 * sim.battle_progress) / 100} height={12} rx={3} fill="#C65D3B" />
            <text x={90} y={10} textAnchor="middle" dominantBaseline="central" fontSize={10.5} fontWeight={700} fill="#2B2622">{sim.battle_progress}% destroyed</text>
          </g>
        </g>
      )}

      {(scene === 'BATTLE_ENDED' || scene === 'RESULTS') && (
        <g>
          <g opacity={0.45}><Base progress={res?.destruction ?? 100} /></g>
          {/* loot coins raining into the results card */}
          {res?.victory && [70, 120, 360, 410, 150, 330].map((x, i) => (
            <circle key={i} cx={x} r={7} fill="#D9A441" stroke="#8A6418" strokeWidth={2}>
              <animate attributeName="cy" values={`-10;${H + 10}`} dur={`${1.6 + (i % 3) * 0.4}s`} begin={`${i * 0.25}s`} repeatCount="indefinite" />
            </circle>
          ))}
          <rect x={W / 2 - 150} y={48} width={300} height={150} rx={12} fill="#FBF8F2" stroke="#C7BDB0" strokeWidth={1.5} />
          <text x={W / 2} y={74} textAnchor="middle" dominantBaseline="central" fontSize={17} fontWeight={700}
            fontFamily='"Fraunces", Georgia, serif' fill={res?.victory ? '#496636' : '#A63D2F'}>{res?.victory ? 'Victory' : 'Defeat'}</text>
          {[0, 1, 2].map(i => <Star key={i} cx={W / 2 - 62 + i * 62} cy={i === 1 ? 112 : 120} on={!!res && i < res.stars} />)}
          <text x={W / 2} y={160} textAnchor="middle" fontSize={12.5} fill="#2B2622">{res?.destruction ?? 0}% destruction</text>
          <text x={W / 2} y={180} textAnchor="middle" fontSize={11.5} fontFamily='"JetBrains Mono", monospace' fill="#7A7066">
            +{compactNumber(res?.loot_gained.gold)} gold · +{compactNumber(res?.loot_gained.elixir)} elixir
          </text>
        </g>
      )}

      {/* ---------- overlays: what RaidOS can see right now ---------- */}
      {overlay === 'CONNECTION_LOST' && (
        <g>
          <rect width={W} height={H} fill="#2B2622" opacity={0.72} />
          <g transform={`translate(${W / 2} ${H / 2 - 20})`} stroke="#F9E7E4" strokeWidth={4} fill="none" strokeLinecap="round">
            <path d="M-36 -6a52 52 0 0 1 72 0" /><path d="M-22 8a32 32 0 0 1 44 0" /><circle cy={22} r={3} fill="#F9E7E4" />
            <path d="M-40 -26L40 34" stroke="#A63D2F" strokeWidth={5} />
          </g>
          <text x={W / 2} y={H / 2 + 38} textAnchor="middle" fontSize={15} fontWeight={700} fill="#FBF8F2">Connection lost</text>
          <text x={W / 2} y={H / 2 + 58} textAnchor="middle" fontSize={11.5} fill="#EDE6D8">RaidOS stopped acting and saved its journal</text>
        </g>
      )}
      {overlay === 'RECONNECTING' && (
        <g><rect width={W} height={H} fill="#2B2622" opacity={0.45} />
          <text x={W / 2} y={H / 2} textAnchor="middle" fontSize={15} fontWeight={700} fill="#FBF8F2">Reconnecting… checking the real battle state</text></g>
      )}
      {overlay === 'SESSION_UNKNOWN' && (
        <g>
          <rect width={W} height={H} fill="#2B2622" opacity={0.6} />
          <text x={W / 2} y={H / 2 - 10} textAnchor="middle" dominantBaseline="central" fontSize={64} fontWeight={700} fontFamily='"Fraunces", Georgia, serif' fill="#D9A441">?</text>
          <text x={W / 2} y={H / 2 + 44} textAnchor="middle" fontSize={13} fontWeight={600} fill="#FBF8F2">Server cannot confirm the battle state</text>
        </g>
      )}
      {overlay === 'SERVER_MAINTENANCE' && (
        <g>
          <rect width={W} height={H} fill="#2B2622" opacity={0.55} />
          <g transform={`translate(${W / 2} ${H / 2 - 22})`}>
            <path d="M-26 22 L0 -26 L26 22 Z" fill="#D9A441" stroke="#2B2622" strokeWidth={3} strokeLinejoin="round" />
            <rect x={-26} y={4} width={52} height={7} fill="#FBF8F2" />
            <g>
              <path d="M34 -6 l16 -16 m-4 -4 a7 7 0 1 0 8 8" stroke="#FBF8F2" strokeWidth={4} fill="none" strokeLinecap="round" />
              <animateTransform attributeName="transform" type="rotate" values="0 42 -14;-25 42 -14;0 42 -14" dur="1s" repeatCount="indefinite" />
            </g>
          </g>
          <text x={W / 2} y={H / 2 + 30} textAnchor="middle" fontSize={15} fontWeight={700} fill="#FBF8F2">Server maintenance</text>
          <text x={W / 2} y={H / 2 + 50} textAnchor="middle" fontSize={11.5} fill="#EDE6D8">RaidOS waits a bit longer each try and resumes by itself</text>
        </g>
      )}
      {overlay === 'UNEXPECTED_POPUP' && (
        <g>
          <rect width={W} height={H} fill="#2B2622" opacity={0.35} />
          <rect x={W / 2 - 140} y={H / 2 - 50} width={280} height={100} rx={12} fill="#FBF8F2" stroke="#C65D3B" strokeWidth={2} />
          <text x={W / 2} y={H / 2 - 18} textAnchor="middle" fontSize={13} fontWeight={700} fill="#9F4021">Special offer!</text>
          <text x={W / 2} y={H / 2 + 4} textAnchor="middle" fontSize={11.5} fill="#2B2622">{(sim.popup ?? '').slice(0, 42)}</text>
          <rect x={W / 2 - 28} y={H / 2 + 18} width={56} height={22} rx={5} fill="#EDE6D8" />
          <text x={W / 2} y={H / 2 + 29} textAnchor="middle" dominantBaseline="central" fontSize={11} fill="#2B2622">Close ✕</text>
        </g>
      )}
    </svg>
  )
}
