// All REST calls to the FastAPI backend live here.
// Vite proxies /api to http://127.0.0.1:8000 during development.
import axios, { AxiosError } from 'axios'
import type {
  ActionResult, ChaosTest, DashboardStats, ExecutionDetail, ExecutionSummary, Graph,
  AdapterInfo, Analytics, AuditEntry, CheckpointT, AppSettings, RunParams, CompanionAdvice, CompanionSessionT, JournalStep, SystemHealth, RaidSession, RecoveryEvent, RunReport, Schedule, SimulatorSnapshot, Template, Workflow, WorkflowVersion,
} from '../types'

const http = axios.create({ baseURL: '/api', timeout: 30000 })

/** Turn any API error into a readable message. */
export function errorMessage(err: unknown): string {
  if (err instanceof AxiosError) {
    const detail = (err.response?.data as { detail?: unknown })?.detail
    if (typeof detail === 'string') return detail
    if (Array.isArray(detail)) return detail.map((d: { msg?: string }) => d.msg).join('; ')
    if (!err.response) return 'Backend unreachable - is the FastAPI server running on port 8000?'
    return err.message
  }
  return String(err)
}

export const api = {
  // workflows
  workflows: () => http.get<Workflow[]>('/workflows').then(r => r.data),
  workflow: (id: number) => http.get<Workflow>(`/workflows/${id}`).then(r => r.data),
  createWorkflow: (name: string, description: string, graph: Graph) =>
    http.post<{ workflow: Workflow; version_number: number; message: string }>('/workflows', { name, description, graph }).then(r => r.data),
  updateWorkflow: (id: number, name: string, description: string, graph: Graph) =>
    http.put<{ workflow: Workflow; version_number: number; message: string }>(`/workflows/${id}`, { name, description, graph }).then(r => r.data),
  versions: (id: number) => http.get<WorkflowVersion[]>(`/workflows/${id}/versions`).then(r => r.data),

  templates: () => http.get<Template[]>('/workflows/templates').then(r => r.data),
  fromTemplate: (key: string) => http.post<{ workflow: Workflow; message: string }>(`/workflows/from-template/${key}`).then(r => r.data),

  // executions
  report: (id: string) => http.get<RunReport>(`/executions/${id}/report`).then(r => r.data),
  executions: () => http.get<ExecutionSummary[]>('/executions').then(r => r.data),
  activeExecution: () => http.get<{ active: ExecutionDetail | null; latest: ExecutionDetail | null }>('/executions/active').then(r => r.data),
  execution: (id: string) => http.get<ExecutionDetail>(`/executions/${id}`).then(r => r.data),
  journal: (id: string) =>
    http.get<{ execution: ExecutionSummary; steps: JournalStep[]; recovery_events: RecoveryEvent[] }>(`/executions/${id}/journal`).then(r => r.data),
  start: (workflow_id: number, reset_simulator = true) =>
    http.post<ActionResult>('/executions/start', { workflow_id, reset_simulator }).then(r => r.data),
  pause: (id: string) => http.post<ActionResult>(`/executions/${id}/pause`).then(r => r.data),
  resume: (id: string) => http.post<ActionResult>(`/executions/${id}/resume`).then(r => r.data),
  stop: (id: string) => http.post<ActionResult>(`/executions/${id}/stop`).then(r => r.data),
  confirm: (id: string) => http.post<ActionResult>(`/executions/${id}/confirm`).then(r => r.data),
  emergencyStop: () => http.post<ActionResult>('/executions/emergency-stop').then(r => r.data),
  restartBackend: () => http.post<ActionResult>('/executions/restart-backend').then(r => r.data),

  // sessions
  session: (id: string) =>
    http.get<{ session: RaidSession; execution: ExecutionSummary; simulator: SimulatorSnapshot; recovery_history: RecoveryEvent[] }>(`/sessions/${id}`).then(r => r.data),
  disconnect: (id: string) => http.post<ActionResult>(`/sessions/${id}/disconnect`).then(r => r.data),
  reconnect: (id: string) => http.post<ActionResult>(`/sessions/${id}/reconnect`).then(r => r.data),
  setSessionStatus: (id: string, status: 'ACTIVE' | 'ENDED' | 'UNKNOWN') =>
    http.post<ActionResult>(`/sessions/${id}/set-status`, { status }).then(r => r.data),

  // simulator
  simulator: () => http.get<SimulatorSnapshot>('/simulator/state').then(r => r.data),
  simulatorEvent: (event: string) => http.post<ActionResult>('/simulator/action', { event }).then(r => r.data),
  resetSimulator: () => http.post<ActionResult>('/simulator/reset', {}).then(r => r.data),

  // chaos
  chaosScenarios: () => http.get<{ chaos_type: string; description: string }[]>('/chaos/scenarios').then(r => r.data),
  chaosReplay: (chaos_type: string) => http.post<ChaosTest>('/chaos/replay', { chaos_type }).then(r => r.data),
  chaosReplayAll: () => http.post<{ passed: number; total: number; results: ChaosTest[] }>('/chaos/replay-all').then(r => r.data),
  chaosInjectLive: (chaos_type: string, execution_id: string) =>
    http.post<{ chaos_type: string; message: string }>('/chaos/inject', { chaos_type, execution_id }).then(r => r.data),
  chaosHistory: () => http.get<ChaosTest[]>('/chaos/history').then(r => r.data),

  // autopilot
  schedules: () => http.get<Schedule[]>('/autopilot/schedules').then(r => r.data),
  createSchedule: (body: { name: string; workflow_id: number; mode: 'once' | 'every'; interval_minutes: number; sessions_total: number; start_at?: string | null }) =>
    http.post<Schedule>('/autopilot/schedules', body).then(r => r.data),
  toggleSchedule: (id: number) => http.post<Schedule>(`/autopilot/schedules/${id}/toggle`).then(r => r.data),
  runScheduleNow: (id: number) => http.post<Schedule>(`/autopilot/schedules/${id}/run-now`).then(r => r.data),
  deleteSchedule: (id: number) => http.delete(`/autopilot/schedules/${id}`),

  // system health & failsafes
  health: () => http.get<SystemHealth>('/system/health').then(r => r.data),
  systemFault: (fault: string) => http.post<{ message: string }>('/system/fault', { fault }).then(r => r.data),
  backupNow: () => http.post<{ ok: boolean; file?: string; detail?: string }>('/system/backup').then(r => r.data),
  integrityCheck: () => http.post<{ ok: boolean; result: string }>('/system/integrity').then(r => r.data),

  // settings
  settings: () => http.get<AppSettings>('/settings').then(r => r.data),
  saveSettings: (changes: Record<string, number | boolean>) => http.put<AppSettings>('/settings', changes).then(r => r.data),

  // real game companion
  companionSessions: () => http.get<CompanionSessionT[]>('/companion/sessions').then(r => r.data),
  companionStart: (game: string, raids_planned: number, battle_minutes: number) =>
    http.post<CompanionSessionT>('/companion/sessions', { game, raids_planned, battle_minutes }).then(r => r.data),
  companionEvent: (id: string, kind: string, data: Record<string, number | string> = {}) =>
    http.post<CompanionSessionT>(`/companion/sessions/${id}/events`, { kind, data }).then(r => r.data),
  companionTrouble: (id: string, what: string) =>
    http.post<{ advice: CompanionAdvice; session: CompanionSessionT }>(`/companion/sessions/${id}/trouble`, { what }).then(r => r.data),
  companionEnd: (id: string) => http.post<CompanionSessionT>(`/companion/sessions/${id}/end`).then(r => r.data),

  audit: (actor?: string) => http.get<AuditEntry[]>('/dashboard/audit', { params: { limit: 300, actor: actor || undefined } }).then(r => r.data),
  checkpoints: (id: string) => http.get<CheckpointT[]>(`/dashboard/checkpoints/${id}`).then(r => r.data),
  chaosCustom: (body: { chaos_type: string; raids: number; at_raid: number; seed: number; intensity?: number | null; restart_failures: number }) =>
    http.post<ChaosTest>('/chaos/custom', body).then(r => r.data),

  // operator tools
  analytics: () => http.get<Analytics>('/dashboard/analytics').then(r => r.data),
  runParams: (id: string) => http.get<RunParams>(`/executions/${id}/params`).then(r => r.data),
  setRunParams: (id: string, changes: Record<string, number | string>) =>
    http.patch<{ ok: boolean; applied: string[] }>(`/executions/${id}/params`, changes).then(r => r.data),
  decide: (id: string, choice: 'confirm_done' | 'confirm_not_done' | 'cancel' | 'rollback') =>
    http.post<{ ok: boolean; decision?: string; reason: string; undone?: string[]; kept?: string[] }>(`/executions/${id}/decide`, { choice }).then(r => r.data),
  rollback: (id: string) => http.post<{ ok: boolean; reason: string; undone: string[]; kept: string[]; skipped: string[] }>(`/executions/${id}/rollback`).then(r => r.data),

  // dashboard
  adapters: () => http.get<AdapterInfo[]>('/dashboard/adapters').then(r => r.data),
  stats: () => http.get<DashboardStats>('/dashboard/stats').then(r => r.data),
  recent: () => http.get<ExecutionSummary[]>('/dashboard/recent-executions').then(r => r.data),
}
