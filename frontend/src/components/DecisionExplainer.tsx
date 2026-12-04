// "How RaidOS decided": animates one recovery decision.
// The three sources of truth light up one after another, then the decision
// stamp lands. Everything shown comes from the real RecoveryEvent.
import type { ReactNode } from 'react'
import { BookOpen, Eye, Target, ArrowRight } from 'lucide-react'
import type { RecoveryEvent } from '../types'
import { timeOf } from '../utils/format'

const STAMP: Record<string, string> = {
  RESUME: 'border-emerald-400 text-emerald-300 bg-emerald-900',
  COMPLETE: 'border-emerald-400 text-emerald-300 bg-emerald-900',
  RETRY: 'border-amber-400 text-amber-300 bg-amber-950',
  VERIFY: 'border-amber-400 text-amber-300 bg-amber-950',
  REROUTE: 'border-clay text-indigo-300 bg-indigo-900',
  PAUSE: 'border-rose-400 text-rose-300 bg-rose-900',
}

const MEANING: Record<string, string> = {
  RESUME: 'safe to continue',
  COMPLETE: 'already happened, not repeated',
  RETRY: 'proven not applied, sent once more',
  VERIFY: 'needs more evidence first',
  REROUTE: 'Plan B taken',
  PAUSE: 'waiting for a person',
}

type Obj = Record<string, unknown> | null | undefined
const str = (v: unknown) => (v === null || v === undefined || v === '' ? '—' : String(v))

function Card({ icon, title, delay, children }: { icon: ReactNode; title: string; delay: number; children: ReactNode }) {
  return (
    <div className="rdx-in min-w-0 flex-1 rounded-lg border border-ink-700 bg-ink-900 p-3 shadow-paper" style={{ animationDelay: `${delay}ms` }}>
      <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">{icon}{title}</div>
      <div className="space-y-0.5 text-[12.5px] text-slate-200">{children}</div>
    </div>
  )
}

const Row = ({ k, v }: { k: string; v: unknown }) => (
  <div className="flex justify-between gap-2"><span className="text-slate-500">{k}</span><span className="truncate font-mono text-[11.5px]">{str(v)}</span></div>
)

export default function DecisionExplainer({ event, compact = false }: { event: RecoveryEvent; compact?: boolean }) {
  const j = (event.journal_state ?? {}) as Record<string, unknown>
  const o = (event.observed_state ?? {}) as Record<string, unknown>
  const step = j.step as Obj
  // battle-level view only for connection events; step-level otherwise (incl. maintenance)
  const session = event.scope === 'GAME_SESSION' && !step

  return (
    // `key` on the caller restarts the animation for every new decision
    <div className="space-y-3">
      <style>{`
        @keyframes rdx-in { from { opacity: 0; transform: translateY(6px) } to { opacity: 1; transform: none } }
        @keyframes rdx-stamp { 0% { opacity: 0; transform: scale(1.8) rotate(-8deg) } 70% { opacity: 1; transform: scale(.95) rotate(-2deg) } 100% { opacity: 1; transform: scale(1) rotate(-2deg) } }
        .rdx-in { opacity: 0; animation: rdx-in .35s cubic-bezier(.2,0,0,1) forwards }
        .rdx-stamp { opacity: 0; animation: rdx-stamp .45s cubic-bezier(.2,0,0,1) forwards }
        @media (prefers-reduced-motion: reduce) { .rdx-in, .rdx-stamp { animation: none; opacity: 1 } }
      `}</style>
      <div className={`flex flex-col gap-2 ${compact ? 'md:flex-row' : 'lg:flex-row'} lg:items-stretch`}>
        <Card icon={<Target size={12} />} title="1 · Intended" delay={0}>
          {session
            ? <><Row k="Goal" v="finish the battle" /><Row k="Battle" v={j.raid_id} /></>
            : <><Row k="Step" v={step?.node ?? j.current_node} /><Row k="Action" v={step?.action} /></>}
          <Row k="Raid" v={j.raid ?? step?.raid} />
        </Card>
        <ArrowRight size={16} className="rdx-in hidden shrink-0 self-center text-slate-500 lg:block" style={{ animationDelay: '300ms' }} />
        <Card icon={<BookOpen size={12} />} title="2 · Journal says" delay={400}>
          {session
            ? <><Row k="Saved battle" v={j.raid_id} /><Row k="Saved status" v={j.session_status} /><Row k="Last screen" v={j.last_confirmed_state} /></>
            : <><Row k="Status" v={step?.status} /><Row k="Attempts" v={step?.attempts} /><Row k="Key" v={step?.idempotency_key ? String(step.idempotency_key).split(':').slice(1).join(':') : '—'} /></>}
        </Card>
        <ArrowRight size={16} className="rdx-in hidden shrink-0 self-center text-slate-500 lg:block" style={{ animationDelay: '700ms' }} />
        <Card icon={<Eye size={12} />} title="3 · Simulator shows" delay={800}>
          {o.policy
            ? <><Row k="Failure" v="proven not applied" /><Row k="Policy" v={o.policy} /><Row k="Next step" v={o.rerouted_to} /></>
            : <><Row k="Screen" v={o.display_state} /><Row k="Battle" v={o.battle_id ? `${o.battle_id} (${str(o.session_status).toLowerCase()})` : str(o.session_status).toLowerCase()} /><Row k="Evidence" v={'evidence_event' in o ? (o.evidence_event ? `found ${o.evidence_event}` : 'none') : '—'} /></>}
        </Card>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-ink-700 bg-ink-800 p-3">
        <span className={`rdx-stamp stamp !text-[15px] ${STAMP[event.decision] ?? STAMP.PAUSE}`} style={{ animationDelay: '1250ms' }}>{event.decision}</span>
        <div className="rdx-in min-w-[200px] flex-1" style={{ animationDelay: '1450ms' }}>
          <div className="text-[12px] font-semibold text-slate-400">{MEANING[event.decision]} · {event.scope === 'GAME_SESSION' ? 'game session' : 'workflow'} · {event.trigger.replace(/_/g, ' ')} · {timeOf(event.created_at)}</div>
          <p className="text-[13px] leading-snug text-slate-200">{event.reason}</p>
        </div>
      </div>
    </div>
  )
}
