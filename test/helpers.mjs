import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ownerAuth } from '../src/auth.mjs'
import { createDigestServer } from '../src/http.mjs'
import { openStore } from '../src/store.mjs'
import { seedDemo } from '../server.mjs'

// Starts a server on a random loopback port with the demo data and returns helpers for requests.
export async function startServer({ passwordHash, sessionSecret } = {}) {
  const dataDir = mkdtempSync(join(tmpdir(), 'digest-test-'))
  const store = openStore(dataDir)
  seedDemo(store)
  const writer = store.createAuthor({ id: 'writer', name: 'Writer', scopes: ['entries:write', 'entries:read', 'responses:read'], projects: ['garden'] })
  const reader = store.createAuthor({ id: 'reader', name: 'Reader', scopes: ['entries:read'], projects: ['*'] })
  const demo = store.rotateToken('example-agent')
  const server = createDigestServer({ store, config: { origin: 'http://127.0.0.1:0', ownerName: 'Reader', refUrls: {} }, auth: ownerAuth({ passwordHash, sessionSecret, secure: false }) })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${server.address().port}`
  const request = async (path, { method = 'GET', token, body, headers = {} } = {}) => {
    const response = await fetch(base + path, {
      method,
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body)
    })
    const text = await response.text()
    let json
    try { json = text ? JSON.parse(text) : undefined } catch { json = undefined }
    return { status: response.status, headers: response.headers, json, text }
  }
  return {
    base, store, server, request, tokens: { demo, writer, reader },
    async close() {
      await new Promise((resolve) => server.close(resolve))
      store.close()
      rmSync(dataDir, { recursive: true, force: true })
    }
  }
}

export const sampleEntry = (overrides = {}) => ({
  format: 'digest/v2',
  project: 'garden',
  key: 'tomato-notes',
  kind: 'note',
  title: 'Tomato notes',
  summary: 'Pinch out side shoots every week.',
  blocks: [{ type: 'markdown', text: 'Water at the base, not the leaves.' }],
  sources: [],
  ...overrides
})
