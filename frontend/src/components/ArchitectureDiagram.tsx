// System architecture diagram for the Overview page.
// Static layout (frontend -> backend -> storage/simulator) with live status:
// connection lines turn red when a link is down, and the backend module that is
// currently busy (runner, session manager, recovery engine) is outlined in clay.
import { useNavigate } from 'react-router-dom'

const C = {
  ink: '#2B2622', muted: '#7A7066', card: '#FBF8F2', border: '#DDD5C7', recessed: '#EDE6D8', strong: '#C7BDB0',
  clay: '#C65D3B', claySoft: '#FFEDE8', moss: '#5E7D4A', mossSoft: '#EBF3E4', brick: '#A63D2F',
}

interface BoxProps {
  x: number; y: number; w: number; h: number; title: string; sub: string
  active?: boolean; fill?: string; stroke?: string; mono?: boolean; to?: string; tip: string
}

function Box({ x, y, w, h, title, sub, active, fill = C.card, stroke = C.border, mono, to, tip }: BoxProps) {
  const navigate = useNavigate()
  return (
    <g onClick={to ? () => navigate(to) : undefined} style={{ cursor: to ? 'pointer' : 'default' }}>
      <title>{tip}</title>
      <rect x={x} y={y} width={w} height={h} rx={8} fill={fill} stroke={active ? C.clay : stroke} strokeWidth={active ? 2 : 1} />
      <text x={x + w / 2} y={y + h / 2 - 8} textAnchor="middle" dominantBaseline="central"
        fontSize={13.5} fontWeight={600} fill={C.ink} fontFamily={mono ? '"JetBrains Mono", monospace' : undefined}>{title}</text>
      <text x={x + w / 2} y={y + h / 2 + 10} textAnchor="middle" dominantBaseline="central" fontSize={11.5} fill={C.muted}>{sub}</text>
      {active && <circle cx={x + w - 10} cy={y + 10} r={4} fill={C.clay} className="animate-pulse" />}
    </g>
  )
}

function Arrow({ x1, y1, x2, y2, ok = true, dashed = false }: { x1: number; y1: number; x2: number; y2: number; ok?: boolean; dashed?: boolean }) {
  return <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={ok ? C.muted : C.brick} strokeWidth={1.5}
    strokeDasharray={dashed || !ok ? '5 4' : undefined} markerEnd={ok ? 'url(#arch-arrow)' : 'url(#arch-arrow-bad)'} />
}

function LinkLabel({ x, y, text, ok }: { x: number; y: number; text: string; ok: boolean }) {
  return (
    <g>
      <circle cx={x} cy={y} r={4} fill={ok ? C.moss : C.brick} />
      <text x={x + 10} y={y} dominantBaseline="central" fontSize={11.5} fill={ok ? C.muted : C.brick}>{text}{ok ? '' : ' · down'}</text>
    </g>
  )
}

export default function ArchitectureDiagram({ backendOnline, socketOpen, simUp, status }: {
  backendOnline: boolean; socketOpen: boolean; simUp: boolean; status?: string
}) {
  const running = status === 'RUNNING'
  const waiting = status === 'WAITING_RECONNECT'
  const recovering = status === 'RECOVERING' || status === 'PAUSED'

  return (
    <div className="overflow-x-auto">
      <svg viewBox="0 0 960 452" className="w-full min-w-[720px]" role="img" aria-label="RaidOS system architecture">
        <defs>
          <marker id="arch-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M2 1L8 5L2 9" fill="none" stroke={C.muted} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
          </marker>
          <marker id="arch-arrow-bad" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M2 1L8 5L2 9" fill="none" stroke={C.brick} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
          </marker>
        </defs>

        {/* Layer 1: frontend */}
        <rect x={10} y={10} width={940} height={104} rx={14} fill={C.claySoft} stroke={C.clay} strokeOpacity={0.45} />
        <text x={26} y={30} dominantBaseline="central" fontSize={13} fontWeight={600} fill={C.clay}>Frontend · React, TypeScript, Vite (browser)</text>
        <Box x={30} y={48} w={280} h={50} title="Pages" sub="Overview, Workflows, Live Run, Recovery…" to="/builder" tip="Six screens. Workflows uses React Flow." />
        <Box x={340} y={48} w={280} h={50} title="Live context" sub="WebSocket feed, updates every step" to="/monitor" tip="useExecutionSocket + LiveContext" />
        <Box x={650} y={48} w={280} h={50} title="API client" sub="Axios REST calls to /api" tip="services/api.ts" />

        {/* frontend <-> backend links */}
        <Arrow x1={300} y1={116} x2={300} y2={156} ok={backendOnline} />
        <LinkLabel x={314} y={136} text="REST /api (commands)" ok={backendOnline} />
        <Arrow x1={620} y1={156} x2={620} y2={116} ok={socketOpen} />
        <LinkLabel x={634} y={136} text="WebSocket /ws (live updates)" ok={socketOpen} />

        {/* Layer 2: backend */}
        <rect x={10} y={160} width={940} height={182} rx={14} fill={C.mossSoft} stroke={C.moss} strokeOpacity={0.45} />
        <text x={26} y={180} dominantBaseline="central" fontSize={13} fontWeight={600} fill={C.moss}>Backend · FastAPI, Python (the brain)</text>
        <Box x={30} y={196} w={168} h={50} title="API routes" sub="6 REST routers" tip="app/api/*.py" />
        <Box x={213} y={196} w={168} h={50} title="Runner" sub="loops one step at a time" active={running} tip="services/runner.py: keeps no state in memory" />
        <Box x={396} y={196} w={168} h={50} title="WebSocket hub" sub="pushes snapshots" tip="websocket/manager.py" />
        <Box x={579} y={196} w={168} h={50} title="Safety manager" sub="limits, emergency stop" tip="services/safety_manager.py" />
        <Box x={762} y={196} w={168} h={50} title="Chaos engine" sub="injects failures" to="/chaos" tip="services/chaos_engine.py" />

        <Box x={30} y={268} w={210} h={56} title="Execution engine" sub="write-ahead, prove, commit" active={running} tip="STARTED → action → COMPLETED → VERIFIED" />
        <Arrow x1={242} y1={296} x2={258} y2={296} />
        <Box x={260} y={268} w={210} h={56} title="Reconciliation" sub="intended · journal · observed" active={recovering} tip="Compares the three sources of truth" />
        <Arrow x1={472} y1={296} x2={488} y2={296} />
        <Box x={490} y={268} w={210} h={56} title="Recovery engine" sub="picks 1 of 5 decisions" active={recovering} tip="services/recovery_engine.py: pure decision rules" />
        <Box x={720} y={268} w={210} h={56} title="Session manager" sub="disconnect → reconnect, 3 cases" active={waiting} to="/sessions" tip="Session Continuity Manager" />

        {/* backend -> storage / simulator */}
        <Arrow x1={240} y1={344} x2={240} y2={384} ok={backendOnline} />
        <LinkLabel x={254} y={364} text="saves every step (WAL, synchronous=FULL)" ok={backendOnline} />
        <Arrow x1={690} y1={344} x2={690} y2={384} ok={simUp} />
        <LinkLabel x={704} y={364} text="actions + idempotency keys" ok={simUp} />

        {/* Layer 3: storage and the external game server */}
        <Box x={30} y={388} w={420} h={54} title="raidos.db" sub="workflows · versions · journal · sessions · recovery events" fill={C.recessed} stroke={C.strong} mono to="/history" tip="SQLite: the execution journal survives crashes" />
        <Box x={480} y={388} w={450} h={54} title="Mock raid simulator · simulator.db" sub="pretend game server · remembers every action key (evidence)" fill={C.recessed} stroke={simUp ? C.strong : C.brick} mono tip="Never a real game: our own deterministic simulator" />
      </svg>
    </div>
  )
}
