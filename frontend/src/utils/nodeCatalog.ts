// The 12 workflow node types available in the builder.
// `handles` lists named output branches (condition: true/false, repeat: loop/done).

export type NodeCategory = 'control' | 'observe' | 'action' | 'village'

export interface NodeSpec {
  type: string
  label: string
  category: NodeCategory
  description: string
  handles?: { id: string; label: string }[]
  hasInput: boolean
  hasOutput: boolean
  sensitive?: boolean
  canFallback?: boolean  // supports an "If this step fails" policy (Plan B / skip)
}

export const NODE_CATALOG: NodeSpec[] = [
  { type: 'start', label: 'Start', category: 'control', description: 'Entry point of the workflow.', hasInput: false, hasOutput: true },
  { type: 'check_army', label: 'Check Army', category: 'observe', description: 'Observe army readiness. Trains the army only if it is not ready.', hasInput: true, hasOutput: true, canFallback: true },
  { type: 'search_match', label: 'Search Match', category: 'action', description: 'Search (or skip to) a new opponent base.', hasInput: true, hasOutput: true, canFallback: true },
  { type: 'check_loot', label: 'Check Loot', category: 'observe', description: 'Read the loot of the base on screen.', hasInput: true, hasOutput: true },
  {
    type: 'condition', label: 'Condition', category: 'control', description: 'Branch on loot. TRUE and FALSE outputs.',
    handles: [{ id: 'true', label: 'TRUE' }, { id: 'false', label: 'FALSE' }], hasInput: true, hasOutput: false,
  },
  { type: 'execute_deployment', label: 'Execute Deployment', category: 'action', description: 'Deploy troops - starts the simulated battle. Never repeated.', hasInput: true, hasOutput: true, sensitive: true, canFallback: true },
  { type: 'record_result', label: 'Record Result', category: 'village', description: 'Wait for the battle to end, collect and record the verified result.', hasInput: true, hasOutput: true },
  { type: 'return_home', label: 'Return Home', category: 'village', description: 'Go back to the village.', hasInput: true, hasOutput: true, canFallback: true },
  { type: 'retrain_army', label: 'Retrain Army', category: 'village', description: 'Train a new army for the next raid.', hasInput: true, hasOutput: true, canFallback: true },
  { type: 'manage_resources', label: 'Manage Resources', category: 'village', description: 'Spend SIMULATED resources on upgrades (gems need manual confirmation).', hasInput: true, hasOutput: true, sensitive: true, canFallback: true },
  {
    type: 'repeat', label: 'Repeat', category: 'control', description: 'Loop back for the next raid until the count is reached.',
    handles: [{ id: 'loop', label: 'LOOP' }, { id: 'done', label: 'DONE' }], hasInput: true, hasOutput: false,
  },
  { type: 'end', label: 'End', category: 'control', description: 'Workflow finished.', hasInput: true, hasOutput: false },
]

export const CATEGORY_STYLE: Record<NodeCategory, { ring: string; chip: string; dot: string }> = {
  control: { ring: 'border-violet-500/40', chip: 'bg-violet-500/15 text-violet-300', dot: 'bg-violet-400' },
  observe: { ring: 'border-sky-500/40', chip: 'bg-sky-500/15 text-sky-300', dot: 'bg-sky-400' },
  action: { ring: 'border-indigo-500/40', chip: 'bg-indigo-500/15 text-indigo-300', dot: 'bg-indigo-400' },
  village: { ring: 'border-teal-500/40', chip: 'bg-teal-500/15 text-teal-300', dot: 'bg-teal-400' },
}

export function specOf(type: string): NodeSpec {
  return NODE_CATALOG.find(n => n.type === type) ?? NODE_CATALOG[0]
}

export function defaultConfig(type: string): Record<string, string | number | boolean> {
  switch (type) {
    case 'condition': return { field: 'loot_total', operator: '>=', value: 800000, adaptive: true, relax_after: 4, relax_pct: 5, floor: 650000 }
    case 'repeat': return { count: 10 }
    case 'execute_deployment': return { strategy: 'balanced', on_failure: 'pause' }
    case 'manage_resources': return { upgrade: 'gold_storage', spend_gold: 50000, spend_gems: 0, on_failure: 'skip' }
    default: return {}
  }
}
