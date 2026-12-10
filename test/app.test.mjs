import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import { hashPassword } from '../src/auth.mjs'
import { startServer } from './helpers.mjs'

const password = 'correct horse battery'
const secret = 'a'.repeat(64)

describe('owner sign-in and answers', () => {
  let app
  let cookie
  before(async () => { app = await startServer({ passwordHash: await hashPassword(password), sessionSecret: secret }) })
  after(() => app.close())

  const owner = (path, options = {}) => app.request(path, { ...options, headers: { Cookie: cookie, Origin: 'http://127.0.0.1:0', 'Sec-Fetch-Site': 'same-origin', ...options.headers } })

  test('the app API is closed until the owner signs in', async () => {
    const session = await app.request('/app/api/session')
    assert.equal(session.json.signed_in, false)
    assert.equal((await app.request('/app/api/home')).status, 401)
    const wrong = await app.request('/app/api/login', { method: 'POST', body: { password: 'not the password' } })
    assert.equal(wrong.status, 401)
    const right = await app.request('/app/api/login', { method: 'POST', body: { password } })
    assert.equal(right.status, 200)
    const setCookie = right.headers.get('set-cookie')
    assert.match(setCookie, /HttpOnly/)
    assert.match(setCookie, /SameSite=Strict/)
    cookie = setCookie.split(';')[0]
    assert.equal((await owner('/app/api/session')).json.signed_in, true)
  })

  test('home lists entries that need an answer', async () => {
    const home = await owner('/app/api/home')
    assert.equal(home.status, 200)
    const titles = home.json.needs_you.map((e) => e.title)
    assert.ok(titles.includes('Three decisions for the first release'))
    assert.ok(home.json.latest.length >= 5)
  })

  test('writes from another origin are refused', async () => {
    const entry = app.store.getEntryByKey('digest-panel', 'release-plan-questions')
    const body = { block_id: 'release-plan', answers: { when: 'next-week' } }
    const cross = await owner(`/app/api/entries/${entry.id}/responses`, { method: 'POST', body, headers: { Origin: 'https://evil.example', 'Sec-Fetch-Site': 'cross-site' } })
    assert.equal(cross.status, 403)
    const noCookie = await app.request(`/app/api/entries/${entry.id}/responses`, { method: 'POST', body })
    assert.equal(noCookie.status, 401)
  })

  test('answers are checked, stored, listed for the agent and acknowledged', async () => {
    const entry = app.store.getEntryByKey('digest-panel', 'release-plan-questions')
    const path = `/app/api/entries/${entry.id}/responses`
    const missing = await owner(path, { method: 'POST', body: { block_id: 'release-plan', answers: {} } })
    assert.equal(missing.status, 400)
    assert.ok(missing.json.details.some((d) => d.path === 'answers.when'))
    const badScale = await owner(path, { method: 'POST', body: { block_id: 'release-plan', answers: { when: 'next-week', confidence: 9 } } })
    assert.equal(badScale.status, 400)

    const sent = await owner(path, { method: 'POST', body: { block_id: 'release-plan', answers: { when: 'next-week', signin: 'Magic link', notify: ['Questions'], confidence: 4 }, comments: { when: 'Notifications matter most.' } } })
    assert.equal(sent.status, 201, JSON.stringify(sent.json))

    const home = await owner('/app/api/home')
    assert.ok(!home.json.needs_you.some((e) => e.id === entry.id))

    const listed = await app.request('/api/v2/responses?unacknowledged_only=true', { token: app.tokens.demo })
    const response = listed.json.responses.find((r) => r.entry_id === entry.id)
    assert.ok(response)
    assert.equal(response.answers.answers.signin, 'Magic link')
    assert.equal(response.entry.key, 'release-plan-questions')

    const notMine = await app.request(`/api/v2/responses/${response.id}/ack`, { method: 'POST', token: app.tokens.writer, body: {} })
    assert.equal(notMine.status, 404)
    const ack = await app.request(`/api/v2/responses/${response.id}/ack`, { method: 'POST', token: app.tokens.demo, body: { note: 'Planned for next week.' } })
    assert.equal(ack.json.acknowledged, true)
    const view = await owner(`/app/api/entries/${entry.id}`)
    assert.equal(view.json.responses[0].acknowledged.note, 'Planned for next week.')
    const after = await app.request('/api/v2/responses?unacknowledged_only=true', { token: app.tokens.demo })
    assert.ok(!after.json.responses.some((r) => r.id === response.id))
  })

  test('quizzes are scored on the server', async () => {
    const entry = app.store.getEntryByKey('garden', 'composting-basics')
    const sent = await owner(`/app/api/entries/${entry.id}/responses`, { method: 'POST', body: { block_id: 'compost-check', answers: { ratio: 'Three to one', browns: ['Dry leaves', 'Coffee grounds'] } } })
    assert.equal(sent.status, 201)
    assert.deepEqual(sent.json.score, { correct: 1, total: 2, results: { ratio: true, browns: false } })
  })

  test('saving an entry adds it to the saved list', async () => {
    const entry = app.store.getEntryByKey('garden', 'raised-bed-material')
    const saved = await owner(`/app/api/saved/${entry.id}`, { method: 'PUT', body: { saved: true } })
    assert.equal(saved.json.saved, true)
    const list = await owner('/app/api/saved')
    assert.deepEqual(list.json.entries.map((e) => e.id), [entry.id])
  })

  test('sign-out clears the cookie', async () => {
    const out = await owner('/app/api/logout', { method: 'POST', body: {} })
    assert.match(out.headers.get('set-cookie'), /Max-Age=0/)
  })
})

describe('the installable app shell', () => {
  let app
  before(async () => { app = await startServer() })
  after(() => app.close())

  test('pages carry a strict content security policy', async () => {
    const page = await app.request('/')
    assert.equal(page.status, 200)
    assert.match(page.headers.get('content-type'), /text\/html/)
    const csp = page.headers.get('content-security-policy')
    assert.match(csp, /default-src 'self'/)
    assert.match(csp, /style-src 'self';/)
    assert.doesNotMatch(csp, /unsafe-inline/)
    assert.match(page.text, /manifest\.webmanifest/)
  })

  test('the service worker carries the app version and shell list', async () => {
    const session = await app.request('/app/api/session')
    const sw = await app.request('/sw.js')
    assert.equal(sw.headers.get('cache-control'), 'no-cache')
    assert.ok(sw.text.includes(session.json.app_version))
    assert.doesNotMatch(sw.text, /__APP_VERSION__|__SHELL__/)
    assert.match(sw.text, /"\/app\.js"/)
    const version = await app.request('/app/api/version')
    assert.equal(version.json.app, session.json.app_version)
  })

  test('the manifest makes the app installable', async () => {
    const manifest = await app.request('/manifest.webmanifest')
    assert.equal(manifest.json.display, 'standalone')
    assert.equal(manifest.json.start_url, '/')
    const sizes = manifest.json.icons.map((i) => i.sizes)
    assert.ok(sizes.includes('192x192') && sizes.includes('512x512'))
    for (const icon of manifest.json.icons) assert.equal((await app.request(icon.src)).status, 200, icon.src)
  })

  test('an open app is only reachable without sign-in in loopback mode', async () => {
    const home = await app.request('/app/api/home')
    assert.equal(home.status, 200)
    const unknownAsset = await app.request('/app/assets/a_missing')
    assert.equal(unknownAsset.status, 404)
    assert.equal((await app.request('/health')).json.status, 'ok')
  })
})
