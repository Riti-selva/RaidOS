// Journal: every run with its proof-carrying journal and recovery report.
import { useEffect, useState } from 'react'
import { BookOpen, RefreshCw } from 'lucide-react'
import { api, errorMessage } from '../services/api'
import type { ExecutionSummary } from '../types'
import { Badge, Empty, PageHeader, Panel } from '../components/ui'
import { JournalModal } from '../components/Journal'
import { dateTimeOf } from '../utils/format'

export default function History() {
  const [rows, setRows] = useState<ExecutionSummary[]>([])
  const [error, setError] = useState('')
  const [open, setOpen] = useState<string | null>(null)

  const load = () => api.executions().then(r => { setRows(r); setError('') }).catch(e => setError(errorMessage(e)))
  useEffect(() => { load() }, [])

  return (
    <div>
      <PageHeader title="Journal" subtitle="Every execution, pinned to the workflow version it ran with. Open one to inspect its proof-carrying journal and recovery report."
        actions={<button className="btn-ghost" onClick={load}><RefreshCw size={14} /> Refresh</button>} />
      {error && <div className="mb-4 text-sm text-rose-300">{error}</div>}
      <Panel bodyClass="p-0">
        {rows.length === 0 ? <div className="p-4"><Empty>No executions yet</Empty></div> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="text-[11px] uppercase tracking-wider text-slate-500">
                <tr className="border-b border-ink-700">
                  {['Execution ID', 'Workflow', 'Version', 'Total raids', 'Completed', 'Failed', 'Recovery events', 'Start time', 'End time', 'Final status', ''].map(h =>
                    <th key={h} className="whitespace-nowrap px-3 py-2.5 font-medium">{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.id} className="border-b border-ink-800 last:border-0 hover:bg-ink-800/40">
                    <td className="px-3 py-2 mono text-slate-400">{r.id}</td>
                    <td className="px-3 text-slate-200">{r.workflow_name}</td>
                    <td className="px-3"><Badge value={`v${r.version_number}`} tone="violet" dot={false} raw /></td>
                    <td className="px-3 tabular-nums">{r.total_raids}</td>
                    <td className="px-3 tabular-nums text-emerald-300">{r.raids_completed}</td>
                    <td className="px-3 tabular-nums text-rose-300">{r.raids_failed}</td>
                    <td className="px-3 tabular-nums text-amber-300">{r.recovery_count}</td>
                    <td className="whitespace-nowrap px-3 text-slate-500">{dateTimeOf(r.started_at)}</td>
                    <td className="whitespace-nowrap px-3 text-slate-500">{dateTimeOf(r.ended_at)}</td>
                    <td className="px-3"><Badge value={r.status} /></td>
                    <td className="px-3"><button className="btn-ghost !py-1" onClick={() => setOpen(r.id)}><BookOpen size={13} /> Journal</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      {open && <JournalModal executionId={open} onClose={() => setOpen(null)} />}
    </div>
  )
}
