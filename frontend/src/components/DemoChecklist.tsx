// Guided demo for judges on the Overview page.
// Each step ticks itself off from real data (the live run, recovery events, chaos tests).
import { Link } from 'react-router-dom'
import { CheckCircle2, Circle, Compass } from 'lucide-react'
import type { DashboardStats, ExecutionDetail } from '../types'
import { Panel } from './ui'

interface Step { title: string; detail: string; done: boolean; to: string; cta: string }

export default function DemoChecklist({ live, stats }: { live: ExecutionDetail | null; stats: DashboardStats | null }) {
  const ex = live?.execution
  const events = live?.recovery_events ?? []
  const disconnected = events.some(e => e.trigger === 'network_disconnect')
  const reconnected = events.some(e => e.trigger === 'reconnect' && e.scope === 'GAME_SESSION')
  const sim = live?.simulator

  const steps: Step[] = [
    { title: 'Start the 10-raid routine', detail: 'Quick Start, or Fixate & Run on Workflows', done: !!ex, to: '/builder', cta: 'Workflows' },
    { title: 'Let a few raids finish', detail: 'Every step is written down, done, then proven (VERIFIED)', done: (ex?.raids_completed ?? 0) >= 3, to: '/monitor', cta: 'Live Arena' },
    { title: 'Cut the connection mid-battle', detail: 'Live Arena → Demo controls → Disconnect during a battle', done: disconnected, to: '/monitor', cta: 'Live Arena' },
    { title: 'Reconnect and watch the decision', detail: 'Recovery → Reconnect: same battle resumed, not redeployed', done: reconnected, to: '/sessions', cta: 'Recovery' },
    { title: 'Check nothing was repeated', detail: 'Simulator panel: deployments = battles', done: reconnected && !!sim && sim.deploy_count === sim.battle_counter, to: '/monitor', cta: 'Live Arena' },
    { title: 'Run every real-world scenario', detail: '14 situations with comic-strip reports', done: (stats?.chaos_tests_total ?? 0) >= 14, to: '/scenarios', cta: 'Scenario Lab' },
    { title: 'Open the run report', detail: 'Loot chart, automation value, recovery timeline', done: false, to: '/history', cta: 'Reports' },
  ]
  const count = steps.filter(s => s.done).length

  return (
    <Panel title="Guided demo" icon={<Compass size={15} />} bodyClass="p-3"
      actions={<span className="font-mono text-[12px] text-slate-400">{count}/{steps.length} done</span>}>
      <ol className="grid gap-2 md:grid-cols-2 xl:grid-cols-4">
        {steps.map((s, i) => (
          <li key={s.title} className={`flex gap-2.5 rounded-lg border p-3 ${s.done ? 'border-emerald-400/40 bg-emerald-900' : 'border-ink-700 bg-ink-900'}`}>
            {s.done ? <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-emerald-400" /> : <Circle size={17} className="mt-0.5 shrink-0 text-slate-600" />}
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-semibold text-slate-100"><span className="font-mono text-slate-500">{i + 1}.</span> {s.title}</div>
              <div className="mt-0.5 text-[12px] leading-snug text-slate-500">{s.detail}</div>
              <Link to={s.to} className="mt-1.5 inline-block text-[12px] font-medium text-indigo-300 hover:underline">Open {s.cta} →</Link>
            </div>
          </li>
        ))}
      </ol>
    </Panel>
  )
}
