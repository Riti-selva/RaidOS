// Small reusable UI pieces: badges, stat cards, panels, progress bars.
import type { ReactNode } from 'react'
import { FlaskConical } from 'lucide-react'
import { humanize } from '../utils/format'

const TONES: Record<string, string> = {
  green: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
  blue: 'border-indigo-500/30 bg-indigo-500/10 text-indigo-300',
  sky: 'border-sky-500/30 bg-sky-500/10 text-sky-300',
  violet: 'border-violet-500/30 bg-violet-500/10 text-violet-300',
  orange: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
  red: 'border-rose-500/30 bg-rose-500/10 text-rose-300',
  gray: 'border-ink-500 bg-ink-800 text-slate-400',
}

export function toneOf(value: string | null | undefined): keyof typeof TONES {
  switch (value) {
    case 'VERIFIED': case 'COMPLETED': case 'CONNECTED': case 'RESUME': case 'COMPLETE': case 'RECOVERED':
    case 'ACTIVE': case 'ONLINE': case 'PASSED':
      return 'green'
    case 'REROUTE':
      return 'violet'
    case 'RUNNING': case 'STARTED': case 'RECOVERING': case 'RECONNECTING': case 'RECONCILING':
      return 'blue'
    case 'VERIFY': case 'RETRY': case 'WAIT': case 'SERVER_MAINTENANCE': case 'PAUSED': case 'WAITING_RECONNECT': case 'WAITING_FOR_CONNECTION':
    case 'UNKNOWN': case 'MANUAL_VERIFICATION_REQUIRED': case 'ENDED':
      return 'orange'
    case 'FAILED': case 'STOPPED': case 'DISCONNECTED': case 'PAUSE': case 'CONNECTION_LOST': case 'OFFLINE':
      return 'red'
    case 'PENDING': case 'NONE':
      return 'gray'
    default:
      return 'violet'
  }
}

export function Badge({ value, tone, dot = true, raw = false }: { value: string | null | undefined; tone?: string; dot?: boolean; raw?: boolean }) {
  const t = TONES[tone ?? toneOf(value)] ?? TONES.gray
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[11px] font-semibold tracking-wide ${t}`}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80" />}
      {raw ? value : value ? value.replace(/_/g, ' ') : '—'}
    </span>
  )
}

export function Panel({ title, icon, actions, children, className = '', bodyClass = 'p-4' }: {
  title?: ReactNode; icon?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; bodyClass?: string
}) {
  return (
    <section className={`panel ${className}`}>
      {title && (
        <header className="panel-head">
          <div className="flex items-center gap-2">
            {icon && <span className="text-slate-500">{icon}</span>}
            <h3 className="panel-title">{title}</h3>
          </div>
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={bodyClass}>{children}</div>
    </section>
  )
}

export function StatCard({ label, value, icon, hint, accent = 'text-slate-100' }: {
  label: string; value: ReactNode; icon?: ReactNode; hint?: ReactNode; accent?: string
}) {
  return (
    <div className="panel px-4 py-3.5">
      <div className="flex items-center justify-between">
        <span className="label">{label}</span>
        <span className="text-slate-500">{icon}</span>
      </div>
      <div className={`mt-2 text-2xl font-semibold tabular-nums ${accent}`}>{value}</div>
      {hint && <div className="mt-1 text-xs text-slate-500">{hint}</div>}
    </div>
  )
}

export function KV({ k, children }: { k: string; children: ReactNode }) {
  return (
    <div className="kv border-b border-ink-800 last:border-0">
      <span className="text-slate-500">{k}</span>
      <span className="text-right text-slate-200">{children}</span>
    </div>
  )
}

export function Progress({ value, tone = 'bg-indigo-500' }: { value: number; tone?: string }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-ink-700">
      <div className={`h-full rounded-full transition-all duration-500 ${tone}`} style={{ width: `${value}%` }} />
    </div>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-dashed border-ink-600 px-4 py-8 text-center text-sm text-slate-500">{children}</div>
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="font-display text-[26px] font-semibold leading-tight tracking-tight text-slate-100">{title}</h1>
        {subtitle && <p className="mt-1 max-w-3xl text-sm text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function DemoBar({ children, note = 'Test tools: in a real deployment failures happen by themselves and RaidOS recovers automatically. These buttons cause them on purpose so you can watch.' }: { children: ReactNode; note?: string }) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-dashed border-amber-400/70 bg-amber-950 px-4 py-3">
      <span className="inline-flex items-center gap-1.5 rounded-[4px] border border-amber-400/70 px-1.5 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-amber-300"><FlaskConical size={12} /> Demo controls</span>
      <div className="flex flex-wrap gap-2">{children}</div>
      <span className="basis-full text-[12px] text-amber-300/90">{note}</span>
    </div>
  )
}

export { humanize }
