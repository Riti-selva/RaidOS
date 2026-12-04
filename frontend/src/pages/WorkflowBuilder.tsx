// PAGE 2 - Visual Workflow Builder (React Flow).
// Drag nodes from the palette, connect them, edit properties, save (= new version), run.
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  addEdge, Background, Controls, MiniMap, ReactFlow, ReactFlowProvider, useEdgesState, useNodesState,
  useReactFlow, type Connection, type Edge, type Node,
} from '@xyflow/react'
import { AlertTriangle, FilePlus2, GitCommitVertical, Play, Save, Trash2 } from 'lucide-react'
import { api, errorMessage } from '../services/api'
import { useLive } from '../context/LiveContext'
import { useToast } from '../context/ToastContext'
import { nodeTypes, NODE_ICONS } from '../nodes/RaidNode'
import type { Graph, RaidNodeData, Template, Workflow, WorkflowVersion } from '../types'
import { CATEGORY_STYLE, defaultConfig, NODE_CATALOG, specOf } from '../utils/nodeCatalog'
import { validateGraph } from '../utils/graph'
import { dateTimeOf } from '../utils/format'
import { edgeLabel, edgeStyle } from '../components/WorkflowCanvas'
import { Badge } from '../components/ui'

type FlowNode = Node<RaidNodeData>

const toFlowEdges = (g: Graph): Edge[] => g.edges.map(e => ({ ...e, label: edgeLabel(e.sourceHandle), ...edgeStyle(e.sourceHandle) }))

function BuilderInner() {
  const [workflows, setWorkflows] = useState<Workflow[]>([])
  const [current, setCurrent] = useState<Workflow | null>(null)
  const [versions, setVersions] = useState<WorkflowVersion[]>([])
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [nodes, setNodes, onNodesChange] = useNodesState<FlowNode>([])
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [templates, setTemplates] = useState<Template[]>([])
  const [showTemplates, setShowTemplates] = useState(false)
  const wrapper = useRef<HTMLDivElement>(null)
  const { screenToFlowPosition } = useReactFlow()
  const { isActive, live, refresh } = useLive()
  const toast = useToast()
  const navigate = useNavigate()

  const loadWorkflow = useCallback((wf: Workflow) => {
    setCurrent(wf); setName(wf.name); setDescription(wf.description)
    setNodes(wf.graph.nodes as FlowNode[]); setEdges(toFlowEdges(wf.graph))
    setSelectedId(null); setDirty(false)
    api.versions(wf.id).then(setVersions).catch(() => setVersions([]))
  }, [setNodes, setEdges])

  useEffect(() => {
    api.workflows().then(list => {
      setWorkflows(list)
      const first = list.find(w => w.is_sample) ?? list[0]
      if (first) loadWorkflow(first)
    }).catch(e => toast(errorMessage(e), 'error'))
  }, [loadWorkflow, toast])

  const selected = nodes.find(n => n.id === selectedId) ?? null
  const errors = useMemo(() => validateGraph(nodes, edges), [nodes, edges])

  // ---- editing --------------------------------------------------------
  const onConnect = useCallback((c: Connection) => {
    setEdges(eds => {
      // one outgoing edge per source handle keeps branches unambiguous
      const filtered = eds.filter(e => !(e.source === c.source && (e.sourceHandle ?? null) === (c.sourceHandle ?? null)))
      return addEdge({ ...c, id: `e-${c.source}-${c.target}-${c.sourceHandle ?? 'out'}`, label: edgeLabel(c.sourceHandle), ...edgeStyle(c.sourceHandle) }, filtered)
    })
    setDirty(true)
  }, [setEdges])

  const onDrop = useCallback((ev: DragEvent) => {
    ev.preventDefault()
    const type = ev.dataTransfer.getData('application/raidos-node')
    if (!type) return
    const spec = specOf(type)
    const position = screenToFlowPosition({ x: ev.clientX, y: ev.clientY })
    const id = `${type}_${Math.random().toString(36).slice(2, 7)}`
    setNodes(ns => [...ns, { id, type: 'raidNode', position, data: { nodeType: type, label: spec.label, config: defaultConfig(type) } }])
    setSelectedId(id)
    setDirty(true)
  }, [screenToFlowPosition, setNodes])

  const updateSelected = (patch: Partial<RaidNodeData>) => {
    if (!selected) return
    setNodes(ns => ns.map(n => n.id === selected.id ? { ...n, data: { ...n.data, ...patch } } : n))
    setDirty(true)
  }
  const updateConfig = (key: string, value: string | number | boolean) =>
    updateSelected({ config: { ...(selected?.data.config ?? {}), [key]: value } })

  const deleteSelected = () => {
    if (!selected) return
    setNodes(ns => ns.filter(n => n.id !== selected.id))
    setEdges(es => es.filter(e => e.source !== selected.id && e.target !== selected.id))
    setSelectedId(null); setDirty(true)
  }

  useEffect(() => { api.templates().then(setTemplates).catch(() => {}) }, [])

  const applyTemplate = async (key: string) => {
    setBusy(true)
    try {
      const r = await api.fromTemplate(key)
      toast(r.message)
      const list = await api.workflows()
      setWorkflows(list)
      loadWorkflow(r.workflow)
      setShowTemplates(false)
    } catch (e) { toast(errorMessage(e), 'error') } finally { setBusy(false) }
  }

  const newWorkflow = () => {
    setCurrent(null); setVersions([]); setName('My Raid Workflow'); setDescription('')
    setNodes([
      { id: 'start', type: 'raidNode', position: { x: 0, y: 100 }, data: { nodeType: 'start', label: 'Start', config: {} } },
      { id: 'end', type: 'raidNode', position: { x: 420, y: 100 }, data: { nodeType: 'end', label: 'End', config: {} } },
    ])
    setEdges([]); setSelectedId(null); setDirty(true)
  }

  // ---- persistence ----------------------------------------------------
  const graph = (): Graph => ({
    nodes: nodes.map(n => ({ id: n.id, type: 'raidNode', position: n.position, data: { nodeType: n.data.nodeType, label: n.data.label, config: n.data.config } })),
    edges: edges.map(e => ({ id: e.id, source: e.source, target: e.target, sourceHandle: e.sourceHandle ?? null })),
  })

  const save = async (): Promise<Workflow | null> => {
    if (errors.length) { toast(`Fix ${errors.length} problem(s) before saving`, 'warn'); return null }
    setBusy(true)
    try {
      const r = current
        ? await api.updateWorkflow(current.id, name, description, graph())
        : await api.createWorkflow(name, description, graph())
      toast(r.message)
      const list = await api.workflows()
      setWorkflows(list)
      setCurrent(r.workflow); setDirty(false)
      api.versions(r.workflow.id).then(setVersions)
      return r.workflow
    } catch (e) { toast(errorMessage(e), 'error'); return null } finally { setBusy(false) }
  }

  const run = async () => {
    const wf = dirty || !current ? await save() : current
    if (!wf) return
    try {
      const r = await api.start(wf.id, true)
      toast(r.message); await refresh(); navigate('/monitor')
    } catch (e) { toast(errorMessage(e), 'error') }
  }

  const runningPinned = isActive && live && current && live.execution.workflow_id === current.id

  return (
    <div className="-mx-6 -my-6 flex h-[calc(100%+3rem)] flex-col">
      {/* toolbar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-ink-700 bg-ink-900/60 px-4 py-2.5">
        <select className="input !w-64" value={current?.id ?? ''} onChange={e => {
          const wf = workflows.find(w => w.id === Number(e.target.value)); if (wf) loadWorkflow(wf)
        }}>
          {!current && <option value="">(unsaved workflow)</option>}
          {workflows.map(w => <option key={w.id} value={w.id}>{w.name}{w.is_sample ? ' (sample)' : ''}</option>)}
        </select>
        {current && <Badge value={`v${current.version_number}`} tone="violet" dot={false} raw />}
        {dirty && <Badge value="UNSAVED CHANGES" tone="orange" />}
        {runningPinned && (
          <span className="text-xs text-sky-300">Running execution is pinned to v{live!.execution.version_number}; saving creates a new version.</span>
        )}
        <div className="ml-auto flex items-center gap-2">
          <button className={showTemplates ? 'btn-primary' : 'btn-ghost'} onClick={() => setShowTemplates(v => !v)}>📚 Templates</button>
          <button className="btn-ghost" onClick={newWorkflow}><FilePlus2 size={14} /> New</button>
          <button className="btn-ghost" onClick={save} disabled={busy || (!dirty && !!current)}><Save size={14} /> Save{current ? ' as new version' : ''}</button>
          <button className="btn-primary" onClick={run} disabled={busy || isActive || errors.length > 0} title={isActive ? 'Another execution is active' : ''}>
            <Play size={14} /> Fixate &amp; Run
          </button>
        </div>
      </div>

      {showTemplates && (
        <div className="pop-in grid gap-3 border-b border-ink-700 bg-ink-950 p-4 sm:grid-cols-2 xl:grid-cols-4">
          {templates.map(t => (
            <button key={t.key} disabled={busy} onClick={() => applyTemplate(t.key)}
              className="card-lift flex items-start gap-3 rounded-xl border border-ink-700 bg-ink-900 p-3 text-left disabled:opacity-50">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-ink-800 text-[26px]">{t.emoji}</span>
              <span className="min-w-0">
                <span className="block font-display text-[15px] font-semibold text-slate-100">{t.name}</span>
                <span className="mt-0.5 block text-[12px] leading-snug text-slate-500">{t.description}</span>
                <span className="mt-1 inline-block text-[12px] font-medium text-indigo-300">Use this template →</span>
              </span>
            </button>
          ))}
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        {/* palette */}
        <aside className="w-52 shrink-0 overflow-auto border-r border-ink-700 bg-ink-900/40 p-3">
          <div className="label mb-2">Nodes · drag onto canvas</div>
          <div className="space-y-1.5">
            {NODE_CATALOG.map(spec => {
              const Icon = NODE_ICONS[spec.type]
              return (
                <div key={spec.type} draggable title={spec.description}
                  onDragStart={e => { e.dataTransfer.setData('application/raidos-node', spec.type); e.dataTransfer.effectAllowed = 'move' }}
                  className="flex cursor-grab items-center gap-2 rounded-lg border border-ink-700 bg-ink-850 px-2.5 py-2 text-[12.5px] text-slate-200 hover:border-ink-500 active:cursor-grabbing">
                  <span className={`grid h-6 w-6 place-items-center rounded-md ${CATEGORY_STYLE[spec.category].chip}`}><Icon size={13} /></span>
                  {spec.label}
                </div>
              )
            })}
          </div>
          <p className="mt-4 text-[11px] leading-relaxed text-slate-500">Select a node or edge and press <kbd className="rounded bg-ink-700 px-1">Delete</kbd> to remove it. Condition and Repeat nodes have two outputs.</p>
        </aside>

        {/* canvas */}
        <div ref={wrapper} className="min-w-0 flex-1" onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = 'move' }} onDrop={onDrop}>
          <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} colorMode="light"
            onNodesChange={c => { onNodesChange(c); if (c.some(x => x.type !== 'select' && x.type !== 'dimensions')) setDirty(true) }}
            onEdgesChange={c => { onEdgesChange(c); if (c.some(x => x.type === 'remove')) setDirty(true) }}
            onConnect={onConnect}
            onNodeClick={(_, n) => setSelectedId(n.id)}
            onPaneClick={() => setSelectedId(null)}
            onNodesDelete={() => setSelectedId(null)}
            deleteKeyCode={['Backspace', 'Delete']}
            fitView proOptions={{ hideAttribution: true }}>
            <Background color="#D4CBBC" gap={20} size={1.4} />
            <MiniMap pannable zoomable nodeColor="#DDD5C7" maskColor="rgba(246,241,231,.75)" />
            <Controls />
          </ReactFlow>
        </div>

        {/* properties */}
        <aside className="w-80 shrink-0 overflow-auto border-l border-ink-700 bg-ink-900/40 p-4">
          {selected ? (
            <NodeProperties node={selected} onLabel={l => updateSelected({ label: l })} onConfig={updateConfig} onDelete={deleteSelected} />
          ) : (
            <div className="space-y-4">
              <div>
                <div className="label mb-1.5">Workflow name</div>
                <input className="input" value={name} maxLength={120} onChange={e => { setName(e.target.value); setDirty(true) }} />
              </div>
              <div>
                <div className="label mb-1.5">Description</div>
                <textarea className="input min-h-[84px]" value={description} onChange={e => { setDescription(e.target.value); setDirty(true) }} />
              </div>
              <div>
                <div className="label mb-1.5">Validation</div>
                {errors.length === 0
                  ? <div className="text-[13px] text-emerald-300">✓ Workflow is runnable</div>
                  : <ul className="space-y-1">{errors.map(e => <li key={e} className="flex gap-1.5 text-[12.5px] text-amber-300"><AlertTriangle size={13} className="mt-0.5 shrink-0" />{e}</li>)}</ul>}
              </div>
              <div>
                <div className="label mb-1.5">Version history (immutable)</div>
                {versions.length === 0 ? <div className="text-[12.5px] text-slate-500">Not saved yet</div> : (
                  <ul className="space-y-1.5">
                    {versions.map(v => (
                      <li key={v.id} className="flex items-center gap-2 text-[12.5px]">
                        <GitCommitVertical size={14} className="text-violet-400" />
                        <span className="font-medium text-slate-200">v{v.version_number}</span>
                        <span className="text-slate-500">{v.node_count} nodes</span>
                        <span className="ml-auto text-[11px] text-slate-500">{dateTimeOf(v.created_at)}</span>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="mt-2 text-[11px] leading-relaxed text-slate-500">Workflow Fixate: each save creates a new version. A running execution keeps using the version it started with.</p>
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}

function NodeProperties({ node, onLabel, onConfig, onDelete }: {
  node: FlowNode; onLabel: (v: string) => void; onConfig: (k: string, v: string | number | boolean) => void; onDelete: () => void
}) {
  const d = node.data
  const spec = specOf(d.nodeType)
  const c = d.config ?? {}
  const num = (k: string, label: string, min = 0, max?: number, step = 1) => (
    <div>
      <div className="label mb-1.5">{label}</div>
      <input className="input" type="number" min={min} max={max} step={step} value={Number(c[k] ?? 0)}
        onChange={e => onConfig(k, Math.max(min, Math.min(max ?? Infinity, Number(e.target.value))))} />
    </div>
  )
  return (
    <div className="space-y-4">
      <div>
        <Badge value={spec.label.toUpperCase()} tone="violet" dot={false} raw />
        <p className="mt-2 text-[12.5px] leading-relaxed text-slate-400">{spec.description}</p>
        <div className="mt-1 mono text-slate-600">id: {node.id}</div>
      </div>
      <div>
        <div className="label mb-1.5">Label</div>
        <input className="input" value={d.label} maxLength={120} onChange={e => onLabel(e.target.value)} />
      </div>

      {d.nodeType === 'condition' && (
        <>
          <div>
            <div className="label mb-1.5">Field</div>
            <select className="input" value={String(c.field ?? 'loot_total')} onChange={e => onConfig('field', e.target.value)}>
              <option value="loot_total">Total loot (gold + elixir)</option>
              <option value="gold">Gold</option>
              <option value="elixir">Elixir</option>
              <option value="dark_elixir">Dark elixir</option>
            </select>
          </div>
          <div>
            <div className="label mb-1.5">Operator</div>
            <select className="input" value={String(c.operator ?? '>=')} onChange={e => onConfig('operator', e.target.value)}>
              {['>=', '>', '<=', '<', '=='].map(o => <option key={o}>{o}</option>)}
            </select>
          </div>
          {num('value', 'Threshold', 0, undefined, 50000)}
          <div className="rounded-lg border border-ink-700 bg-ink-800 p-3">
            <label className="flex cursor-pointer items-center gap-2 text-[13px] font-medium text-slate-200">
              <input type="checkbox" checked={!!c.adaptive} onChange={e => onConfig('adaptive', e.target.checked)} className="accent-[#C65D3B]" />
              Adaptive threshold (automation)
            </label>
            <p className="mt-1 text-[11.5px] text-slate-500">If no base passes after a few searches, lower the bar step by step instead of searching forever.</p>
            {!!c.adaptive && (
              <div className="mt-2 grid grid-cols-3 gap-2">
                {num('relax_after', 'After searches', 1, 15)}
                {num('relax_pct', 'Lower % each', 1, 50)}
                {num('floor', 'Never below', 0, undefined, 50000)}
              </div>
            )}
          </div>
          <p className="text-[11.5px] text-slate-500">Connect <b className="text-emerald-300">TRUE</b> to Execute Deployment and <b className="text-amber-300">FALSE</b> back to Search Match to search again.</p>
        </>
      )}
      {d.nodeType === 'repeat' && num('count', 'Number of raids (1-50)', 1, 50)}
      {d.nodeType === 'execute_deployment' && (
        <div>
          <div className="label mb-1.5">Deployment strategy (simulated)</div>
          <select className="input" value={String(c.strategy ?? 'balanced')} onChange={e => onConfig('strategy', e.target.value)}>
            {['balanced', 'funnel', 'air', 'ground'].map(o => <option key={o}>{o}</option>)}
          </select>
        </div>
      )}
      {d.nodeType === 'manage_resources' && (
        <>
          <div>
            <div className="label mb-1.5">Upgrade</div>
            <select className="input" value={String(c.upgrade ?? 'gold_storage')} onChange={e => onConfig('upgrade', e.target.value)}>
              {['gold_storage', 'elixir_storage', 'barracks', 'walls'].map(o => <option key={o}>{o}</option>)}
            </select>
          </div>
          {num('spend_gold', 'Simulated gold to spend', 0, 500000, 10000)}
          {num('spend_gems', 'Simulated gems to spend', 0, 500)}
          {Number(c.spend_gems) > 0 && <p className="text-[11.5px] text-amber-300">Gem spending pauses the workflow until an operator confirms it.</p>}
        </>
      )}

      {spec.canFallback && (
        <div className="rounded-lg border border-dashed border-clay/60 bg-indigo-900 p-3">
          <div className="label mb-1.5 !text-indigo-300">If this step fails</div>
          <select className="input" value={String(c.on_failure ?? 'pause')} onChange={e => onConfig('on_failure', e.target.value)}>
            <option value="pause">Pause and ask a person</option>
            <option value="fallback">Take Plan B (alternative path)</option>
            <option value="skip">Skip it and continue (non-critical step)</option>
          </select>
          <p className="mt-2 text-[11.5px] leading-snug text-slate-400">
            {c.on_failure === 'fallback'
              ? 'Connect the orange "Plan B" handle at the bottom of this node to the step RaidOS should try instead.'
              : c.on_failure === 'skip'
                ? 'RaidOS moves on to the next step. Use only for steps the raid does not depend on.'
                : 'RaidOS stops and shows the reason until someone resumes.'}
            {' '}Plan B and skip only happen when RaidOS can prove the failed action changed nothing in the game. Uncertain failures are always verified first.
          </p>
        </div>
      )}

      <button className="btn-danger w-full" onClick={onDelete} disabled={d.nodeType === 'start'}><Trash2 size={14} /> Delete node</button>
    </div>
  )
}

export default function WorkflowBuilder() {
  return <ReactFlowProvider><BuilderInner /></ReactFlowProvider>
}
