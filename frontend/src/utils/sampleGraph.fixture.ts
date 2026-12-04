// Minimal copy of the backend sample workflow, used by unit tests only.
const n = (id: string, nodeType: string, config: Record<string, unknown> = {}) => ({ id, data: { nodeType, config } })
const e = (source: string, target: string, sourceHandle?: string) => ({ source, target, sourceHandle })

export const SAMPLE_NODES_FOR_TEST = [
  n('start', 'start'), n('check_army', 'check_army'), n('search', 'search_match'), n('check_loot', 'check_loot'),
  n('loot_ok', 'condition', { field: 'loot_total', operator: '>=', value: 800000 }), n('deploy', 'execute_deployment'),
  n('record', 'record_result'), n('home', 'return_home'), n('retrain', 'retrain_army'), n('resources', 'manage_resources'),
  n('repeat', 'repeat', { count: 10 }), n('end', 'end'),
]

export const SAMPLE_EDGES_FOR_TEST = [
  e('start', 'check_army'), e('check_army', 'search'), e('search', 'check_loot'), e('check_loot', 'loot_ok'),
  e('loot_ok', 'deploy', 'true'), e('loot_ok', 'search', 'false'), e('deploy', 'record'), e('record', 'home'),
  e('home', 'retrain'), e('retrain', 'resources'), e('resources', 'repeat'), e('repeat', 'check_army', 'loop'),
  e('repeat', 'end', 'done'),
]
