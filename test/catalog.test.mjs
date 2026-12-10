import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'
import { components, validateEntry } from '../src/catalog.mjs'

const envelope = (blocks, extra = {}) => ({ format: 'digest/v2', project: 'garden', key: 'k', kind: 'report', title: 'T', summary: 'S', blocks, sources: [], ...extra })

test('every component example is a valid block', () => {
  for (const [type, component] of Object.entries(components)) {
    const result = validateEntry(envelope([component.example]))
    assert.equal(result.ok, true, `${type}: ${JSON.stringify(result.errors)}`)
  }
})

test('every tracked example entry is valid', () => {
  const dir = new URL('../examples/', import.meta.url)
  const names = readdirSync(dir).filter((n) => n.endsWith('.json'))
  assert.ok(names.length >= 4)
  for (const name of names) {
    const result = validateEntry(JSON.parse(readFileSync(new URL(name, dir), 'utf8')))
    assert.equal(result.ok, true, `${name}: ${JSON.stringify(result.errors)}`)
  }
})

test('errors carry JSON paths and unknown fields are refused', () => {
  const result = validateEntry(envelope([{ type: 'callout', tone: 'pink', text: 'x', colour: 'red' }, { type: 'nope' }]))
  assert.equal(result.ok, false)
  const paths = result.errors.map((e) => e.path)
  assert.ok(paths.includes('blocks[0].tone'))
  assert.ok(paths.includes('blocks[0].colour'))
  assert.ok(paths.includes('blocks[1].type'))
})

test('containers cannot nest and questions entries need a form', () => {
  const nested = validateEntry(envelope([{ type: 'details', summary: 'S', blocks: [{ type: 'tabs', tabs: [] }] }]))
  assert.ok(nested.errors.some((e) => e.path === 'blocks[0].blocks[0].type'))
  const questions = validateEntry(envelope([{ type: 'markdown', text: 'Hi' }], { kind: 'questions' }))
  assert.ok(questions.errors.some((e) => e.path === 'blocks' && /form/.test(e.message)))
})

test('flow edges must name known nodes and mermaid warns', () => {
  const flow = validateEntry(envelope([{ type: 'flow', nodes: [{ id: 'a', label: 'A' }], edges: [{ from: 'a', to: 'b' }] }]))
  assert.equal(flow.ok, false)
  const mermaid = validateEntry(envelope([{ type: 'mermaid', source: 'graph TD\nA-->B' }]))
  assert.equal(mermaid.ok, true)
  assert.ok(mermaid.warnings.length > 0)
})

test('a v1 report is converted with a warning', () => {
  const v1 = { project: 'garden', key: 'old', title: 'Old', summary: 'S', takeaways: ['One'], sections: [{ title: 'Part', body: 'Text' }, { type: 'bar', title: 'Counts', unit: 'n', values: [{ label: 'A', value: 2 }] }], sources: [] }
  const result = validateEntry(v1)
  assert.equal(result.ok, true, JSON.stringify(result.errors))
  assert.deepEqual(result.entry.blocks.map((b) => b.type), ['takeaways', 'markdown', 'chart'])
  assert.ok(result.warnings.some((w) => w.path === 'format'))
})
