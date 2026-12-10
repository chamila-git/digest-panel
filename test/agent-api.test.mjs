import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { sampleEntry, startServer } from './helpers.mjs'

let app
before(async () => { app = await startServer() })
after(() => app.close())

const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082', 'hex')

test('requests without a valid token are refused', async () => {
  assert.equal((await app.request('/api/v2/guide')).status, 401)
  assert.equal((await app.request('/api/v2/guide', { token: 'dp_wrong' })).status, 401)
})

test('the guide and the component catalog describe themselves', async () => {
  const guide = await app.request('/api/v2/guide', { token: app.tokens.writer })
  assert.equal(guide.status, 200)
  assert.deepEqual(guide.json.you.projects, ['garden'])
  const list = await app.request('/api/v2/components', { token: app.tokens.writer })
  assert.equal(list.json.components.length, 21)
  const flow = await app.request('/api/v2/components/flow', { token: app.tokens.writer })
  assert.equal(flow.json.example.type, 'flow')
  assert.equal((await app.request('/api/v2/components/nope', { token: app.tokens.writer })).status, 404)
  const projects = await app.request('/api/v2/projects', { token: app.tokens.writer })
  assert.deepEqual(projects.json.projects.map((p) => p.id), ['garden'])
})

test('publishing creates revisions, skips identical content and detects conflicts', async () => {
  const path = '/api/v2/projects/garden/entries/tomato-notes'
  const first = await app.request(path, { method: 'PUT', token: app.tokens.writer, body: sampleEntry() })
  assert.equal(first.status, 201)
  assert.equal(first.json.revision, 1)
  assert.match(first.json.url, /#\/entry\//)

  const same = await app.request(path, { method: 'PUT', token: app.tokens.writer, body: sampleEntry() })
  assert.equal(same.status, 200)
  assert.equal(same.json.unchanged, true)
  assert.equal(same.json.revision, 1)

  const second = await app.request(path, { method: 'PUT', token: app.tokens.writer, body: sampleEntry({ summary: 'Pinch out side shoots twice a week.' }), headers: { 'If-Match': '1' } })
  assert.equal(second.status, 200)
  assert.equal(second.json.revision, 2)

  const stale = await app.request(path, { method: 'PUT', token: app.tokens.writer, body: sampleEntry({ summary: 'Stale' }), headers: { 'If-Match': '1' } })
  assert.equal(stale.status, 409)
  assert.equal(stale.json.details.current_revision, 2)

  const got = await app.request(`/api/v2/entries/${first.json.id}`, { token: app.tokens.writer })
  assert.equal(got.json.revision, 2)
  assert.equal(got.json.revisions.length, 2)
  const old = await app.request(`/api/v2/entries/${first.json.id}/revisions/1`, { token: app.tokens.writer })
  assert.equal(old.json.entry.summary, 'Pinch out side shoots every week.')
})

test('validation failures come back with paths and nothing is saved', async () => {
  const bad = sampleEntry({ key: 'bad-entry', blocks: [{ type: 'chart', chart: 'pie', title: 'X', x: [], series: [] }] })
  const validate = await app.request('/api/v2/entries/validate', { method: 'POST', token: app.tokens.writer, body: bad })
  assert.equal(validate.json.ok, false)
  assert.ok(validate.json.errors.some((e) => e.path === 'blocks[0].chart'))
  const publish = await app.request('/api/v2/projects/garden/entries/bad-entry', { method: 'PUT', token: app.tokens.writer, body: bad })
  assert.equal(publish.status, 400)
  assert.equal(publish.json.error, 'validation_failed')
  assert.equal(app.store.getEntryByKey('garden', 'bad-entry'), undefined)
})

test('projects, scopes and ownership are enforced', async () => {
  const unknown = await app.request('/api/v2/projects/nowhere/entries/x', { method: 'PUT', token: app.tokens.demo, body: sampleEntry({ project: 'nowhere', key: 'x' }) })
  assert.equal(unknown.status, 400)
  assert.ok(unknown.json.details.some((e) => e.path === 'project' && /registered projects/.test(e.message)))

  const outside = await app.request('/api/v2/projects/digest-panel/entries/x', { method: 'PUT', token: app.tokens.writer, body: sampleEntry({ project: 'digest-panel', key: 'x' }) })
  assert.equal(outside.status, 400)

  const readOnly = await app.request('/api/v2/projects/garden/entries/y', { method: 'PUT', token: app.tokens.reader, body: sampleEntry({ key: 'y' }) })
  assert.equal(readOnly.status, 403)

  const taken = await app.request('/api/v2/projects/garden/entries/composting-basics', { method: 'PUT', token: app.tokens.writer, body: sampleEntry({ key: 'composting-basics' }) })
  assert.equal(taken.status, 403)

  const mismatch = await app.request('/api/v2/projects/garden/entries/one', { method: 'PUT', token: app.tokens.writer, body: sampleEntry({ key: 'two' }) })
  assert.equal(mismatch.status, 400)
})

test('append adds blocks as a new revision and retire hides the entry from the feed', async () => {
  const created = await app.request('/api/v2/projects/garden/entries/log', { method: 'PUT', token: app.tokens.writer, body: sampleEntry({ key: 'log', title: 'Log' }) })
  const appended = await app.request(`/api/v2/entries/${created.json.id}/append`, { method: 'POST', token: app.tokens.writer, body: { base_revision: 1, blocks: [{ type: 'markdown', text: 'Day two.' }] } })
  assert.equal(appended.status, 200)
  assert.equal(appended.json.revision, 2)
  const badAppend = await app.request(`/api/v2/entries/${created.json.id}/append`, { method: 'POST', token: app.tokens.writer, body: { base_revision: 2, blocks: [{ type: 'callout', tone: 'pink', text: 'x' }] } })
  assert.equal(badAppend.status, 400)
  assert.ok(badAppend.json.details.some((e) => e.path === 'blocks[0].tone'))

  const retired = await app.request(`/api/v2/entries/${created.json.id}/retire`, { method: 'POST', token: app.tokens.writer, body: { reason: 'Merged into the season log.' } })
  assert.equal(retired.json.status, 'retired')
  const feed = await app.request('/api/v2/entries?project=garden', { token: app.tokens.writer })
  assert.ok(!feed.json.entries.some((e) => e.id === created.json.id))
  const any = await app.request('/api/v2/entries?project=garden&status=any', { token: app.tokens.writer })
  assert.ok(any.json.entries.some((e) => e.id === created.json.id))
})

test('list_entries respects project access and paging', async () => {
  const mine = await app.request('/api/v2/entries', { token: app.tokens.writer })
  assert.ok(mine.json.entries.every((e) => e.project === 'garden'))
  const page = await app.request('/api/v2/entries?limit=2', { token: app.tokens.reader })
  assert.equal(page.json.entries.length, 2)
  assert.ok(page.json.next_cursor)
  const next = await app.request(`/api/v2/entries?limit=2&cursor=${page.json.next_cursor}`, { token: app.tokens.reader })
  assert.notEqual(next.json.entries[0].id, page.json.entries[0].id)
})

test('images upload, are sniffed and must exist before use', async () => {
  const notImage = await app.request('/api/v2/assets', { method: 'POST', token: app.tokens.writer, body: { filename: 'a.png', alt: 'A', content_base64: Buffer.from('hello').toString('base64') } })
  assert.equal(notImage.status, 400)
  const upload = await app.request('/api/v2/assets', { method: 'POST', token: app.tokens.writer, body: { filename: 'dot.png', alt: 'A dot', content_base64: png.toString('base64') } })
  assert.equal(upload.status, 201)
  assert.equal(upload.json.mime, 'image/png')
  const missing = await app.request('/api/v2/entries/validate', { method: 'POST', token: app.tokens.writer, body: sampleEntry({ blocks: [{ type: 'image', asset: 'a_missing', alt: 'x' }] }) })
  assert.ok(missing.json.errors.some((e) => e.path === 'blocks[0].asset'))
  const ok = await app.request('/api/v2/entries/validate', { method: 'POST', token: app.tokens.writer, body: sampleEntry({ blocks: [{ type: 'image', asset: upload.json.asset, alt: 'A dot' }] }) })
  assert.equal(ok.json.ok, true, JSON.stringify(ok.json.errors))
})

test('previews are stored outside the feed', async () => {
  const preview = await app.request('/api/v2/entries/preview', { method: 'POST', token: app.tokens.writer, body: sampleEntry({ key: 'draft' }) })
  assert.equal(preview.status, 201)
  assert.match(preview.json.url, /#\/preview\//)
  assert.equal(app.store.getEntryByKey('garden', 'draft'), undefined)
})
