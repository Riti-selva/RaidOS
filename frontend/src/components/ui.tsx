// Small reusable UI pieces (Sky Arena game style): badges, panels, XP bars, count-up numbers.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { FlaskConical } from 'lucide-react'
import { humanize } from '../utils/format'

const TONES: Record<string, string> = {
  green: 'border-emerald-400/60 bg-emerald-900 text-emerald-300',
  blue: 'border-indigo-400/60 bg-indigo-900 text-indigo-300',
  sky: 'border-sky-400/60 bg-sky-900 text-sky-300',
  violet: 'border-violet-400/60 bg-violet-900 text-violet-300',
  orange: 'border-amber-400/70 bg-amber-900 text-amber-300',
  red: 'border-rose-400/60 bg-rose-900 text-rose-300',
  gray: 'border-ink-600 bg-ink-800 text-slate-400',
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
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border-2 px-2 py-0.5 text-[11px] font-extrabold uppercase tracking-wide ${t}`}>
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
      <div className={`mt-2 font-display text-2xl tabular-nums ${accent}`}>{value}</div>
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

/** Chunky striped "XP bar". */
export function Progress({ value, tone = 'bg-indigo-500' }: { value: number; tone?: string }) {
  return (
    <div className="h-3.5 w-full overflow-hidden rounded-full border-2 border-ink-700 bg-ink-800 p-[1px]">
      <div className={`xp-fill h-full rounded-full transition-all duration-700 ${tone}`} style={{ width: `${Math.max(value, value > 0 ? 4 : 0)}%` }} />
    </div>
  )
}

/** Animated number that counts up to `value` (non-numbers are shown as-is). */
export function CountUp({ value, duration = 900 }: { value: number | string; duration?: number }) {
  const target = typeof value === 'number' ? value : NaN
  const [shown, setShown] = useState(Number.isNaN(target) ? 0 : target)
  const from = useRef(0)
  useEffect(() => {
    if (Number.isNaN(target)) return
    const start = performance.now()
    const begin = from.current
    let raf = 0
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / duration)
      const eased = 1 - Math.pow(1 - k, 3)
      setShown(Math.round(begin + (target - begin) * eased))
      if (k < 1) raf = requestAnimationFrame(tick)
      else from.current = target
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target, duration])
  return <>{Number.isNaN(target) ? value : shown}</>
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-2xl border-2 border-dashed border-ink-600 bg-ink-850 px-4 py-8 text-center text-sm font-bold text-slate-500">{children}</div>
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="font-display text-[34px] leading-tight tracking-wide text-white [text-shadow:0_3px_0_#1B2547,0_0_18px_rgba(27,37,71,.25)]">{title}</h1>
        {subtitle && <p className="mt-1 inline-block max-w-3xl rounded-xl bg-white/80 px-3 py-1 text-sm font-bold text-slate-400 backdrop-blur">{subtitle}</p>}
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
