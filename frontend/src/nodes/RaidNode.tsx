// Custom React Flow node used for all 12 workflow node types.
import { memo } from 'react'
import { Handle, Position, type NodeProps } from '@xyflow/react'
import {
  ClipboardCheck, Coins, Flag, GitBranch, Home, Play, Repeat, Search, Shield, Swords, UserPlus, Warehouse,
  type LucideIcon,
} from 'lucide-react'
import type { RaidNodeData } from '../types'
import { CATEGORY_STYLE, specOf } from '../utils/nodeCatalog'
import { compactNumber } from '../utils/format'

export const NODE_ICONS: Record<string, LucideIcon> = {
  start: Play, check_army: Shield, search_match: Search, check_loot: Coins, condition: GitBranch,
  execute_deployment: Swords, record_result: ClipboardCheck, return_home: Home, retrain_army: UserPlus,
  manage_resources: Warehouse, repeat: Repeat, end: Flag,
}

const RUNTIME_RING: Record<string, string> = {
  ACTIVE: 'ring-2 ring-indigo-400 pulse-ring',
  VERIFIED: 'ring-1 ring-emerald-500/60',
  UNKNOWN: 'ring-2 ring-amber-400',
  FAILED: 'ring-2 ring-rose-500',
}

function summary(d: RaidNodeData): string | null {
  const c = d.config ?? {}
  switch (d.nodeType) {
    case 'condition': return `${c.field === 'loot_total' ? 'loot' : c.field} ${c.operator} ${compactNumber(Number(c.value))}${c.adaptive ? ' · adaptive' : ''}`
    case 'repeat': return `${c.count} raids`
    case 'execute_deployment': return `strategy: ${c.strategy ?? 'balanced'}`
    case 'manage_resources': return `${compactNumber(Number(c.spend_gold ?? 0))} gold${Number(c.spend_gems) > 0 ? ` · ${c.spend_gems} gems ⚠` : ''}`
    default: return null
  }
}

function RaidNode({ data, selected }: NodeProps) {
  const d = data as RaidNodeData
  const spec = specOf(d.nodeType)
  const style = CATEGORY_STYLE[spec.category]
  const Icon = NODE_ICONS[d.nodeType] ?? Play
  const info = summary(d)
  const runtime = d.runtimeStatus ? RUNTIME_RING[d.runtimeStatus] ?? '' : ''

  return (
    <div className={`min-w-[176px] rounded-sm border-2 border-b-[3px] bg-ink-900 shadow-paper ${style.ring} ${selected ? '!border-indigo-400' : ''} ${runtime}`}>
      {spec.hasInput && <Handle type="target" position={Position.Left} className="!bg-slate-400" />}
      <div className="flex items-center gap-2.5 px-3 py-2.5">
        <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-sm border-2 border-current/20 ${style.chip}`}><Icon size={16} /></span>
        <div className="min-w-0">
          <div className="truncate text-[12.5px] font-semibold text-slate-100">{d.label || spec.label}</div>
          <div className="truncate text-[10.5px] text-slate-500">{info ?? spec.label}</div>
        </div>
      </div>
      {spec.sensitive && <div className="border-t border-ink-700 px-3 py-1 text-[10px] text-amber-300">proof-checked · never repeated</div>}
      {spec.canFallback && d.config?.on_failure === 'fallback' && (
        <div className="relative flex justify-end border-t border-dashed border-clay/50 px-3 py-1 text-[10px] font-bold tracking-wide text-indigo-300">
          PLAN B if it fails
          <Handle id="fallback" type="source" position={Position.Bottom} className="!bg-clay" style={{ left: 'auto', right: 14, bottom: -6 }} />
        </div>
      )}
      {spec.canFallback && d.config?.on_failure === 'skip' && (
        <div className="border-t border-ink-700 px-3 py-1 text-right text-[10px] text-slate-500">skipped if it fails</div>
      )}
      {spec.hasOutput && <Handle type="source" position={Position.Right} className="!bg-indigo-400" />}
      {spec.handles && (
        <div className="flex justify-between border-t border-ink-700 px-3 py-1.5 text-[10px] font-semibold">
          {spec.handles.map((h, i) => (
            <div key={h.id} className={`relative ${i === 0 ? 'text-emerald-300' : 'text-amber-300'}`}>
              {h.label}
              <Handle id={h.id} type="source" position={Position.Bottom}
                className={i === 0 ? '!bg-emerald-400' : '!bg-amber-400'} style={{ left: '50%', bottom: -10 }} />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export default memo(RaidNode)
export const nodeTypes = { raidNode: RaidNode }
