import { describe, expect, it } from 'vitest'
import { compactNumber, humanize, percent, shortId } from './format'
import { defaultConfig, NODE_CATALOG } from './nodeCatalog'
import { validateGraph } from './graph'
import { SAMPLE_EDGES_FOR_TEST, SAMPLE_NODES_FOR_TEST } from './sampleGraph.fixture'

describe('format helpers', () => {
  it('compacts big numbers', () => {
    expect(compactNumber(850000)).toBe('850K')
    expect(compactNumber(1250000)).toBe('1.25M')
    expect(compactNumber(950)).toBe('950')
    expect(compactNumber(null)).toBe('—')
  })
  it('humanizes enum values', () => {
    expect(humanize('WAITING_RECONNECT')).toBe('Waiting Reconnect')
  })
  it('clamps percentages', () => {
    expect(percent(3, 10)).toBe(30)
    expect(percent(20, 10)).toBe(100)
    expect(percent(1, 0)).toBe(0)
  })
  it('shortens ids', () => {
    expect(shortId('exec-4765c10577f0')).toBe('exec-4765c1')
  })
})

describe('node catalog', () => {
  it('has all 12 node types', () => {
    expect(NODE_CATALOG).toHaveLength(12)
  })
  it('gives repeat a default count', () => {
    expect(defaultConfig('repeat').count).toBe(10)
  })
})

describe('graph validation', () => {
  it('accepts the sample graph', () => {
    expect(validateGraph(SAMPLE_NODES_FOR_TEST, SAMPLE_EDGES_FOR_TEST)).toEqual([])
  })
  it('requires a start and an end node', () => {
    const errors = validateGraph([], [])
    expect(errors.some(e => e.includes('Start'))).toBe(true)
    expect(errors.some(e => e.includes('End'))).toBe(true)
  })
  it('requires both condition branches', () => {
    const nodes = SAMPLE_NODES_FOR_TEST
    const edges = SAMPLE_EDGES_FOR_TEST.filter(e => e.sourceHandle !== 'false')
    expect(validateGraph(nodes, edges).some(e => e.includes('false'))).toBe(true)
  })
})
