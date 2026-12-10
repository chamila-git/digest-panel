import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { sampleEntry, startServer } from './helpers.mjs'

let app
before(async () => { app = await startServer() })
after(() => app.close())

const rpc = (body, token = app.tokens.writer) => app.request('/mcp', { method: 'POST', token, body })

test('MCP needs a token', async () => {
  assert.equal((await app.request('/mcp', { method: 'POST', body: { jsonrpc: '2.0', id: 1, method: 'ping' } })).status, 401)
})

test('initialize negotiates a protocol and notifications get 202', async () => {
  const init = await rpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'test', version: '1' } } })
  assert.equal(init.json.result.protocolVersion, '2025-03-26')
  assert.equal(init.json.result.serverInfo.name, 'digest-panel')
  const unknown = await rpc({ jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '1999-01-01' } })
  assert.equal(unknown.json.result.protocolVersion, '2025-06-18')
  const note = await rpc({ jsonrpc: '2.0', method: 'notifications/initialized' })
  assert.equal(note.status, 202)
})

test('tools/list names every tool with a schema', async () => {
  const list = await rpc({ jsonrpc: '2.0', id: 3, method: 'tools/list' })
  const names = list.json.result.tools.map((t) => t.name)
  for (const name of ['get_guide', 'publish_entry', 'validate_entry', 'list_responses', 'acknowledge_response', 'upload_asset']) assert.ok(names.includes(name), name)
  assert.ok(list.json.result.tools.every((t) => t.inputSchema.type === 'object'))
})

test('tools/call publishes, and tool errors come back as isError results', async () => {
  const published = await rpc({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'publish_entry', arguments: { entry: sampleEntry({ key: 'via-mcp' }) } } })
  assert.equal(published.json.result.isError, undefined)
  assert.equal(published.json.result.structuredContent.revision, 1)
  assert.equal(JSON.parse(published.json.result.content[0].text).id, published.json.result.structuredContent.id)

  const invalid = await rpc({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'publish_entry', arguments: { entry: sampleEntry({ key: 'bad', kind: 'poem' }) } } })
  assert.equal(invalid.json.result.isError, true)
  assert.equal(invalid.json.result.structuredContent.error, 'validation_failed')
  assert.ok(invalid.json.result.structuredContent.details.some((e) => e.path === 'kind'))

  const missingTool = await rpc({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'nope' } })
  assert.equal(missingTool.json.error.code, -32602)
  const missingMethod = await rpc({ jsonrpc: '2.0', id: 7, method: 'resources/list' })
  assert.equal(missingMethod.json.error.code, -32601)
})

test('batched messages get batched replies', async () => {
  const batch = await rpc([{ jsonrpc: '2.0', id: 8, method: 'ping' }, { jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'list_projects', arguments: {} } }])
  assert.equal(batch.json.length, 2)
  assert.deepEqual(batch.json[1].result.structuredContent.projects.map((p) => p.id), ['garden'])
})
