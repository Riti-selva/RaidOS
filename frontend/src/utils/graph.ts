// Client-side workflow checks, shown in the builder before saving.
// The backend validates again (never trust the client).
import { specOf } from './nodeCatalog'

interface MinimalNode { id: string; data: { nodeType: string; config?: Record<string, unknown> } }
interface MinimalEdge { source: string; target: string; sourceHandle?: string | null }

export function validateGraph(nodes: MinimalNode[], edges: MinimalEdge[]): string[] {
  const errors: string[] = []
  const starts = nodes.filter(n => n.data.nodeType === 'start')
  if (starts.length !== 1) errors.push('Workflow needs exactly one Start node')
  if (!nodes.some(n => n.data.nodeType === 'end')) errors.push('Workflow needs at least one End node')

  for (const n of nodes) {
    const spec = specOf(n.data.nodeType)
    const out = edges.filter(e => e.source === n.id)
    if (spec.handles) {
      for (const h of spec.handles) {
        if (!out.some(e => e.sourceHandle === h.id)) errors.push(`"${n.id}" is missing its ${h.id} branch`)
      }
    } else if (spec.hasOutput && !out.some(e => e.sourceHandle !== 'fallback')) {
      errors.push(`"${n.id}" has no outgoing connection`)
    }
    if (n.data.config?.on_failure === 'fallback' && !out.some(e => e.sourceHandle === 'fallback')) {
      errors.push(`"${n.id}" uses Plan B but its orange Plan B handle is not connected`)
    }
    if (n.data.nodeType === 'repeat') {
      const count = Number(n.data.config?.count)
      if (!Number.isInteger(count) || count < 1 || count > 50) errors.push('Repeat count must be 1-50')
    }
  }
  return errors
}
