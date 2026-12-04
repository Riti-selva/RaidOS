// Shared TypeScript types that mirror the backend JSON responses.

export type StepStatus = 'PENDING' | 'STARTED' | 'COMPLETED' | 'VERIFIED' | 'FAILED' | 'UNKNOWN'
export type Decision = 'RESUME' | 'VERIFY' | 'RETRY' | 'PAUSE' | 'COMPLETE' | 'REROUTE' | 'WAIT' | 'RESTART' | 'ROLLBACK'

export interface NodeConfig {
  [key: string]: string | number | boolean | undefined
}

export interface RaidNodeData {
  nodeType: string
  label: string
  config: NodeConfig
  // runtime-only decoration (live highlight in the monitor)
  runtimeStatus?: StepStatus | 'ACTIVE'
  [key: string]: unknown
}

export interface GraphNode {
  id: string
  type: string
  position: { x: number; y: number }
  data: RaidNodeData
}

export interface GraphEdge {
  id: string
  source: string
  target: string
  sourceHandle?: string | null
  targetHandle?: string | null
}

export interface Graph {
  nodes: GraphNode[]
  edges: GraphEdge[]
}

export interface Workflow {
  id: number
  name: string
  description: string
  is_sample: boolean
  current_version_id: number | null
  version_number: number
  graph: Graph
  node_count: number
  created_at: string | null
  updated_at: string | null
}

export interface WorkflowVersion {
  id: number
  workflow_id: number
  version_number: number
  node_count: number
  edge_count: number
  created_at: string | null
}

export interface ExecutionSummary {
  id: string
  workflow_id: number
  workflow_name: string
  version_id: number
  version_number: number
  sim_id: string
  status: string
  current_node_key: string | null
  current_raid: number
  total_raids: number
  raids_completed: number
  raids_failed: number
  recovery_count: number
  pause_reason: string | null
  manual_verification_required: boolean
  pending_confirmation: string | null
  is_chaos: boolean
  raid_results?: (BattleResult & { raid: number })[]
  started_at: string | null
  ended_at: string | null
  updated_at: string | null
}

export interface SimEvent {
  event_id: string
  seq: number
  ts: string
  action: string
  key: string | null
  state_after: string
  result: Record<string, unknown>
}

export interface Loot {
  gold: number
  elixir: number
  dark_elixir: number
  total: number
  base_id: string
}

export interface BattleResult {
  battle_id: string
  stars: number
  destruction: number
  victory: boolean
  loot_gained: { gold: number; elixir: number; dark_elixir: number }
}

export interface SimulatorSnapshot {
  sim_id: string
  state: string
  display_state: string
  network_up: boolean
  session_status: string
  battle_id: string | null
  battle_progress: number
  battle_result: BattleResult | null
  army_ready: boolean
  loot: Loot | null
  resources: { gold: number; elixir: number; dark_elixir: number; gems: number }
  popup: string | null
  search_counter: number
  battle_counter: number
  deploy_count: number
  response_pending: boolean
  maintenance?: boolean
  app?: 'RUNNING' | 'CRASHED' | 'FROZEN'
  app_restarts?: number
  reject_next?: string | null
  forced_low_loot: number
  delay_next_response: boolean
  recent_events: SimEvent[]
}

export interface JournalStep {
  step_id: string
  seq: number
  raid_number: number
  node_key: string
  node_type: string
  action: string
  precondition: string
  expected_result: string
  verification_rule: string
  retry_policy: string
  status: StepStatus
  idempotency_key: string
  attempts: number
  verify_attempts: number
  evidence: Record<string, unknown> | null
  response: Record<string, unknown> | null
  error: string | null
  timestamp: string | null
  created_at: string | null
  verified_at: string | null
}

export interface RaidSession {
  session_id: string
  execution_id: string
  workflow_id: number
  raid_id: string | null
  last_confirmed_state: string
  connection_status: string
  session_status: string
  last_observation_at: string | null
  recovery_status: string
  recovery_decision: string | null
  disconnected_at: string | null
  reconnected_at: string | null
}

export interface RecoveryEvent {
  id: number
  execution_id: string
  session_id: string | null
  scope: 'WORKFLOW' | 'GAME_SESSION'
  trigger: string
  decision: Decision
  reason: string
  journal_state: Record<string, unknown> | null
  observed_state: Record<string, unknown> | null
  action_repeated: boolean
  created_at: string | null
}

export interface LogLine {
  id: number
  level: string
  message: string
  created_at: string | null
}

export interface ExecutionDetail {
  execution: ExecutionSummary
  current_node: { key: string; type: string; label: string } | null
  graph: Graph
  step_counts: Record<string, number>
  steps: JournalStep[]
  session: RaidSession | null
  simulator: SimulatorSnapshot
  recovery_events: RecoveryEvent[]
  logs: LogLine[]
}

export interface DashboardStats {
  total_workflows: number
  total_executions: number
  total_raids: number
  successful_raids: number
  failed_raids: number
  recovery_count: number
  chaos_tests_passed: number
  chaos_tests_total: number
  active_execution: ExecutionSummary | null
  simulator: SimulatorSnapshot
  system: Record<string, string | number>
}

export interface ChaosReport {
  failure_type: string
  description: string
  execution_id: string
  injected_at: { raid: number; node: string } | null
  last_saved_state: Record<string, unknown> | null
  observed_state: Record<string, unknown> | null
  reconciliation: { scope: string; trigger: string; decision: Decision; reason: string; action_repeated: boolean }[]
  recovery_decision: Decision
  action_repeated: boolean
  safe_retries: number
  duplicate_keys: string[]
  deploy_count: number
  raids_completed: number
  final_status: string
  expected_final_status: string
  checks: Record<string, boolean>
  notes: string[]
  message?: string
}

export interface ChaosTest {
  id: number
  chaos_type: string
  mode: 'replay' | 'live'
  execution_id: string | null
  passed: boolean
  report: ChaosReport
  created_at: string | null
}

export interface ActionResult {
  ok: boolean
  message: string
  decision: Decision | null
  reason: string | null
  data: Record<string, unknown> | null
}

export interface Template { key: string; name: string; emoji: string; description: string; raids: number }

export interface Schedule {
  id: number
  name: string
  workflow_id: number
  workflow_name: string
  mode: 'once' | 'every'
  interval_minutes: number
  sessions_total: number
  sessions_done: number
  enabled: boolean
  next_run_at: string | null
  last_run_at: string | null
  last_execution_id: string | null
  last_note: string | null
  created_at: string | null
}

export interface RunReport {
  execution_id: string
  workflow_name: string
  version_number: number
  status: string
  raids: (BattleResult & { raid: number })[]
  raids_completed: number
  total_raids: number
  victories: number
  stars: number
  avg_destruction: number
  loot: { gold: number; elixir: number; dark_elixir: number }
  steps_total: number
  steps_verified: number
  decisions: Record<string, number>
  recoveries_automatic: number
  human_interventions: number
  duplicate_actions: number
  duration_seconds: number
  manual_minutes_saved: number
  events: { decision: Decision; scope: string; trigger: string; reason: string; created_at: string }[]
}

export interface AdapterInfo { key: string; name: string; status: string; detail: string }

export interface HealthComponent { key: string; name: string; emoji: string; status: 'ok' | 'degraded' | 'down'; detail: string; fallback: string; metrics: Record<string, unknown> }
export interface SystemHealth {
  overall: 'ok' | 'degraded' | 'down'
  components: HealthComponent[]
  events: { ts: string; component: string; message: string; level: string }[]
  faults: { db_down: boolean }
  backups: { file: string; size_kb: number; created: string }[]
}

export interface SettingSpec { key: string; kind: 'int' | 'bool'; min: number | null; max: number | null; group: string; label: string; help: string }
export interface AppSettings { values: Record<string, number | boolean>; spec: SettingSpec[] }

export interface CompanionEventT { id: number; kind: string; label: string; data: Record<string, number | string>; created_at: string }
export interface CompanionState {
  phase: string | null; phase_label: string; phase_at: string | null; raid: number; raids_done: number
  next_step: string; next_hint: string; battle_seconds_left: number | null; stars: number
  loot: { gold: number; elixir: number; dark_elixir: number }
}
export interface CompanionSessionT {
  id: string; game: string; raids_planned: number; battle_minutes: number; status: string
  created_at: string; ended_at: string | null; state: CompanionState; events: CompanionEventT[]
}
export interface CompanionAdvice { decision: string; emoji: string; title: string; advice: string[]; do_not: string; phase: string | null; seconds_left: number | null }

export interface Analytics {
  recovery_score: number; runs: number; recoveries_total: number; recoveries_automatic: number; recoveries_manual: number
  duplicates_prevented: number; duplicate_actions: number; failed_steps: number; plan_b_moves: number; game_restarts: number
  rollbacks: number; avg_recovery_seconds: number; max_recovery_seconds: number; decisions: Record<string, number>
  per_run: { id: string; name: string; status: string; raids: number; recoveries: number; manual: number; started_at: string }[]
}
export interface RunParams { overrides: Record<string, number | string>; history: { at: string; changes: Record<string, unknown>; raid: number }[]; total_raids: number; strategies: string[] }

export interface AuditEntry { id: number; actor: string; action: string; target: string | null; outcome: string; detail: Record<string, unknown>; created_at: string }
export interface CheckpointT { id: number; raid: number; step_seq: number; raids_completed: number; data: Record<string, unknown>; created_at: string }
