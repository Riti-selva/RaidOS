// Read-only workflow diagram that highlights live progress (used by the monitor).
import { useMemo } from 'react'
import { Background, Controls, ReactFlow, ReactFlowProvider, type Edge, type Node } from '@xyflow/react'
import { nodeTypes } from '../nodes/RaidNode'
import type { Graph, JournalStep, RaidNodeData } from '../types'

export function edgeLabel(handle?: string | null) {
  if (handle === 'fallback') return 'PLAN B'
  return handle ? handle.toUpperCase() : undefined
}

/** Plan B edges are drawn dashed in clay so alternative paths stand out. */
export function edgeStyle(handle?: string | null): Partial<Edge> {
  return handle === 'fallback'
    ? { style: { stroke: '#FF7A00', strokeWidth: 1.8, strokeDasharray: '6 4' }, labelStyle: { fill: '#D85C00', fontWeight: 700 }, zIndex: 1 }
    : {}
}

export default function WorkflowCanvas({ graph, currentKey, steps, height = 360 }: {
  graph: Graph; currentKey: string | null; steps: JournalStep[]; height?: number
}) {
  const { nodes, edges } = useMemo(() => {
    // latest status per node in the current raid
    const latest = new Map<string, string>()
    for (const s of steps) latest.set(s.node_key, s.status)
    const nodes: Node[] = graph.nodes.map(n => ({
      ...n,
      draggable: false,
      data: { ...n.data, runtimeStatus: (n.id === currentKey ? 'ACTIVE' : latest.get(n.id)) as RaidNodeData['runtimeStatus'] },
    }))
    const edges: Edge[] = graph.edges.map(e => ({
      ...e, label: edgeLabel(e.sourceHandle), ...edgeStyle(e.sourceHandle), animated: e.source === currentKey && e.sourceHandle !== 'fallback',
    }))
    return { nodes, edges }
  }, [graph, currentKey, steps])

  return (
    <div style={{ height }} className="overflow-hidden rounded-lg border border-ink-700 bg-ink-950/60">
      <ReactFlowProvider>
        <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} fitView proOptions={{ hideAttribution: true }}
          nodesConnectable={false} elementsSelectable={false} panOnScroll minZoom={0.3} colorMode="light">
          <Background color="#C9DBF5" gap={20} size={1.4} />
          <Controls showInteractive={false} />
        </ReactFlow>
      </ReactFlowProvider>
    </div>
  )
}
