import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { findBlock, interactiveBlocks } from './catalog.mjs'
import { handleRpc } from './mcp.mjs'
import { ApiError, createOperations } from './operations.mjs'

const publicDir = fileURLToPath(new URL('../public/', import.meta.url))
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json'
}
const CSP = "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'"

function loadPublic(basePath) {
  const files = new Map()
  const hash = createHash('sha256').update(basePath)
  for (const name of readdirSync(publicDir).sort()) {
    const path = join(publicDir, name)
    if (!statSync(path).isFile()) continue
    const ext = name.slice(name.lastIndexOf('.'))
    if (!types[ext]) continue
    const raw = readFileSync(path)
    const body = name === 'index.html' || name === 'manifest.webmanifest'
      ? Buffer.from(raw.toString().replaceAll('__BASE_PATH__', basePath))
      : raw
    hash.update(name).update(body)
    files.set('/' + name, { body, type: types[ext] })
  }
  const version = hash.digest('hex').slice(0, 12)
  const sw = files.get('/sw.js')
  if (sw) {
    const shell = [basePath, ...[...files.keys()]
      .filter((path) => path !== '/sw.js' && path !== '/index.html')
      .map((path) => basePath + path.slice(1))]
    sw.body = Buffer.from(sw.body.toString().replace('__APP_VERSION__', version).replace('__SHELL__', JSON.stringify(shell)))
  }
  files.set('/', files.get('/index.html'))
  return { files, version }
}

async function readBody(request, limit) {
  const chunks = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.length
    if (size > limit) throw new ApiError(413, 'too_large', `the request body is limited to ${limit} bytes`)
    chunks.push(chunk)
  }
  if (size === 0) return {}
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new ApiError(400, 'invalid_json', 'the request body is not valid JSON')
  }
}

function send(response, status, body, headers = {}) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...headers })
  response.end(body === undefined ? '' : JSON.stringify(body))
}

function sendError(response, error) {
  if (error instanceof ApiError) {
    send(response, error.status, { error: error.code, message: error.message, ...(error.details ? { details: error.details } : {}) })
  } else {
    console.error(error)
    send(response, 500, { error: 'internal', message: 'Something went wrong on the server.' })
  }
}

const isLoopback = (host) => ['127.0.0.1', 'localhost', '::1', '[::1]'].includes(host)

// Checks the owner's answers to a form, quiz or options block and scores quizzes.
function checkAnswers(block, payload) {
  const problems = []
  const fail = (path, message) => problems.push({ path, message })
  if (!payload || typeof payload !== 'object') throw new ApiError(400, 'validation_failed', 'answers must be an object')
  if (block.type === 'options') {
    const choice = payload.choice
    if (!block.options.some((o) => o.id === choice)) fail('choice', 'must be one of the option ids')
    if (payload.comment !== undefined && (typeof payload.comment !== 'string' || payload.comment.length > 4000)) fail('comment', 'must be text of at most 4000 characters')
    if (problems.length) throw new ApiError(400, 'validation_failed', 'invalid answer', problems)
    return { answers: { choice, comment: payload.comment ?? '' } }
  }
  const answers = payload.answers ?? {}
  const comments = payload.comments ?? {}
  if (typeof answers !== 'object' || Array.isArray(answers)) throw new ApiError(400, 'validation_failed', 'answers must be an object')
  const byId = new Map(block.questions.map((q) => [q.id, q]))
  for (const key of Object.keys(answers)) if (!byId.has(key)) fail(`answers.${key}`, 'is not a question in this block')
  for (const [key, value] of Object.entries(comments)) {
    if (!byId.has(key)) fail(`comments.${key}`, 'is not a question in this block')
    else if (typeof value !== 'string' || value.length > 4000) fail(`comments.${key}`, 'must be text of at most 4000 characters')
  }
  const visible = (q) => !q.show_if || answers[q.show_if.question] === q.show_if.equals
  for (const q of block.questions) {
    const value = answers[q.id]
    const path = `answers.${q.id}`
    const values = new Set((q.options ?? []).map((o) => o.value))
    if (value === undefined || value === null || value === '') {
      if (block.type === 'form' && q.required && visible(q)) fail(path, 'is required')
      continue
    }
    switch (q.type) {
      case 'single':
        if (typeof value !== 'string' || value.length > 500 || (!values.has(value) && !q.allow_other)) fail(path, 'must be one of the options')
        break
      case 'multi':
        if (!Array.isArray(value) || value.some((v) => typeof v !== 'string' || v.length > 500 || (!values.has(v) && !q.allow_other))) fail(path, 'must be a list of options')
        break
      case 'text': case 'date':
        if (typeof value !== 'string' || value.length > 2000) fail(path, 'must be text of at most 2000 characters')
        break
      case 'long-text':
        if (typeof value !== 'string' || value.length > 10000) fail(path, 'must be text of at most 10000 characters')
        break
      case 'scale':
        if (!Number.isInteger(value) || value < q.scale.min || value > q.scale.max) fail(path, `must be a whole number from ${q.scale.min} to ${q.scale.max}`)
        break
      case 'yes-no':
        if (typeof value !== 'boolean') fail(path, 'must be true or false')
        break
    }
  }
  if (payload.thoughts !== undefined && (typeof payload.thoughts !== 'string' || payload.thoughts.length > 10000)) fail('thoughts', 'must be text of at most 10000 characters')
  if (problems.length) throw new ApiError(400, 'validation_failed', 'some answers need fixing', problems)
  const result = { answers: { answers, comments, thoughts: payload.thoughts ?? '' } }
  if (block.type === 'quiz') {
    const results = {}
    for (const q of block.questions) {
      const given = answers[q.id]
      results[q.id] = q.type === 'multi'
        ? Array.isArray(given) && given.length === q.answer.length && q.answer.every((a) => given.includes(a))
        : given === q.answer
    }
    result.score = { correct: Object.values(results).filter(Boolean).length, total: block.questions.length, results }
  }
  return result
}

export function createDigestServer({ store, config, auth }) {
  const { origin, basePath = '/' } = config
  const ops = createOperations(store, { origin, basePath })
  const { files, version } = loadPublic(basePath)
  const open = !auth

  function agentFor(request) {
    const header = request.headers.authorization ?? ''
    const match = /^Bearer\s+(\S+)$/i.exec(header)
    const author = match && store.authorByToken(match[1])
    if (!author) throw new ApiError(401, 'unauthorized', 'send an agent token as Authorization: Bearer <token>')
    return author
  }

  function requireOwner(request, { write = false } = {}) {
    if (!open && !auth.check(request.headers.cookie)) throw new ApiError(401, 'unauthorized', 'sign in first')
    if (write) {
      const origin = request.headers.origin
      const site = request.headers['sec-fetch-site']
      if (site && !['same-origin', 'none'].includes(site)) throw new ApiError(403, 'forbidden', 'cross-site request refused')
      if (origin) {
        let host
        try { host = new URL(origin).hostname } catch { host = '' }
        if (origin !== config.origin && !(open && isLoopback(host))) throw new ApiError(403, 'forbidden', 'cross-origin request refused')
      }
      if (!(request.headers['content-type'] ?? '').startsWith('application/json')) throw new ApiError(415, 'unsupported_media_type', 'send JSON')
    }
  }

  const authorName = (id) => store.getAuthor(id)?.name ?? id
  const card = (entry) => ({ ...entry, author_name: authorName(entry.author) })

  function needsYou(limit = 20) {
    const { entries } = store.listEntries({ limit: 300 })
    const out = []
    for (const entry of entries) {
      const body = store.getRevision(entry.id, entry.revision)?.body
      const pending = interactiveBlocks(body?.blocks).filter((b) => !store.responsesForEntry(entry.id).some((r) => r.revision === entry.revision && r.block_id === b.id))
      if (pending.length) {
        const questions = pending.reduce((n, b) => n + (b.questions?.length ?? 1), 0)
        const due = pending.find((b) => b.due)?.due
        out.push({ ...card(entry), pending: pending.length, questions, due })
      }
      if (out.length >= limit) break
    }
    return out
  }

  async function agentApi(request, response, path, url) {
    const author = agentFor(request)
    const method = request.method
    const q = Object.fromEntries(url.searchParams)
    const body = method === 'GET' ? {} : await readBody(request, 8 * 1024 * 1024)
    let m
    if (method === 'GET' && path === '/guide') return send(response, 200, ops.getGuide(author))
    if (method === 'GET' && path === '/components') return send(response, 200, ops.listComponents())
    if (method === 'GET' && (m = /^\/components\/([a-z-]+)$/.exec(path))) return send(response, 200, ops.describeComponent(m[1]))
    if (method === 'GET' && path === '/projects') return send(response, 200, ops.listProjects(author))
    if (method === 'POST' && path === '/entries/validate') return send(response, 200, ops.validateEntry(author, { entry: body }))
    if (method === 'POST' && path === '/entries/preview') return send(response, 201, ops.previewEntry(author, { entry: body }))
    if (method === 'PUT' && (m = /^\/projects\/([a-z0-9-]+)\/entries\/([a-z0-9-]+)$/.exec(path))) {
      const entry = { ...body, project: body.project ?? m[1], key: body.key ?? m[2] }
      if (entry.project !== m[1] || entry.key !== m[2]) throw new ApiError(400, 'validation_failed', 'project and key in the body must match the URL', [{ path: 'key', message: 'must match the URL' }])
      const ifMatch = request.headers['if-match']
      const base = ifMatch === undefined ? undefined : Number(ifMatch.replace(/"/g, ''))
      if (base !== undefined && !Number.isInteger(base)) throw new ApiError(400, 'validation_failed', 'If-Match must be a revision number')
      const result = ops.publishEntry(author, { entry, base_revision: base })
      return send(response, result.created ? 201 : 200, result)
    }
    if (method === 'GET' && path === '/entries') return send(response, 200, ops.listEntries(author, q))
    if (method === 'GET' && (m = /^\/entries\/([\w-]+)$/.exec(path))) return send(response, 200, ops.getEntry(author, { id: m[1] }))
    if (method === 'GET' && (m = /^\/entries\/([\w-]+)\/revisions\/(\d+)$/.exec(path))) return send(response, 200, ops.getEntry(author, { id: m[1], revision: Number(m[2]) }))
    if (method === 'POST' && (m = /^\/entries\/([\w-]+)\/append$/.exec(path))) return send(response, 200, ops.appendToEntry(author, { id: m[1], ...body }))
    if (method === 'POST' && (m = /^\/entries\/([\w-]+)\/retire$/.exec(path))) return send(response, 200, ops.retireEntry(author, { id: m[1], ...body }))
    if (method === 'POST' && path === '/assets') return send(response, 201, ops.uploadAsset(author, body))
    if (method === 'GET' && path === '/responses') return send(response, 200, ops.listResponses(author, q))
    if (method === 'POST' && (m = /^\/responses\/([\w-]+)\/ack$/.exec(path))) return send(response, 200, ops.acknowledgeResponse(author, { response_id: m[1], note: body.note }))
    throw new ApiError(404, 'not_found', `no route ${method} /api/v2${path}`)
  }

  async function mcp(request, response) {
    if (request.method !== 'POST') return send(response, 405, { error: 'method_not_allowed', message: 'POST JSON-RPC messages to /mcp' }, { Allow: 'POST' })
    const author = agentFor(request)
    const message = await readBody(request, 8 * 1024 * 1024)
    const messages = Array.isArray(message) ? message : [message]
    const replies = messages.map((m) => handleRpc(m, { ops, author })).filter(Boolean)
    if (!replies.length) { response.writeHead(202).end(); return }
    return send(response, 200, Array.isArray(message) ? replies : replies[0])
  }

  async function appApi(request, response, path, url) {
    const method = request.method
    let m
    if (path === '/session' && method === 'GET') {
      return send(response, 200, {
        signed_in: open || auth.check(request.headers.cookie), open,
        owner_name: config.ownerName, ref_urls: config.refUrls, app_version: version
      })
    }
    if (path === '/login' && method === 'POST') {
      if (open) return send(response, 200, { ok: true })
      const body = await readBody(request, 4096)
      const result = await auth.signIn(body.password)
      if (result?.retryAfter) return send(response, 429, { error: 'too_many_attempts', message: 'Too many attempts. Wait a minute.' }, { 'Retry-After': String(result.retryAfter) })
      if (!result) return send(response, 401, { error: 'unauthorized', message: 'That password is not right.' })
      return send(response, 200, { ok: true }, { 'Set-Cookie': result.cookie })
    }
    if (path === '/logout' && method === 'POST') return send(response, 200, { ok: true }, open ? {} : { 'Set-Cookie': auth.clearCookie })

    requireOwner(request, { write: method !== 'GET' })
    if (method === 'GET' && path === '/version') return send(response, 200, { feed: store.feedVersion(), app: version })
    if (method === 'GET' && path === '/home') {
      const { entries } = store.listEntries({ limit: 30 })
      return send(response, 200, { needs_you: needsYou(), latest: entries.map(card) })
    }
    if (method === 'GET' && path === '/asks') {
      const answered = store.db.prepare('SELECT entry_id, MAX(submitted_at) AS at FROM responses GROUP BY entry_id ORDER BY at DESC LIMIT 50').all()
        .map((r) => store.getEntry(r.entry_id)).filter(Boolean).map(card)
      return send(response, 200, { needs_you: needsYou(50), answered })
    }
    if (method === 'GET' && path === '/projects') {
      const counts = Object.fromEntries(store.db.prepare("SELECT project, COUNT(*) AS n FROM entries WHERE status = 'published' GROUP BY project").all().map((r) => [r.project, r.n]))
      return send(response, 200, { projects: store.listProjects().map((p) => ({ ...p, entries: counts[p.id] ?? 0 })) })
    }
    if (method === 'GET' && path === '/entries') {
      const q = url.searchParams
      const offset = Math.max(Number(q.get('offset')) || 0, 0)
      const { entries, more } = store.listEntries({
        project: q.get('project') || undefined, kind: q.get('kind') || undefined, author: q.get('author') || undefined,
        topic: q.get('topic') || undefined, query: q.get('q') || undefined, status: q.get('status') === 'retired' ? 'retired' : 'published', limit: 30, offset
      })
      return send(response, 200, { entries: entries.map(card), next_offset: more ? offset + 30 : null })
    }
    if (method === 'GET' && path === '/saved') {
      const ids = store.savedIds()
      const { entries } = store.listEntries({ ids, status: 'any', limit: 200 })
      return send(response, 200, { entries: ids.map((id) => entries.find((e) => e.id === id)).filter(Boolean).map(card) })
    }
    if (method === 'PUT' && (m = /^\/saved\/([\w-]+)$/.exec(path))) {
      const body = await readBody(request, 1024)
      if (!store.getEntry(m[1])) throw new ApiError(404, 'not_found', 'no such entry')
      store.setSaved(m[1], body.saved === true)
      return send(response, 200, { saved: body.saved === true })
    }
    if (method === 'GET' && (m = /^\/entries\/([\w-]+)$/.exec(path))) {
      const entry = store.getEntry(m[1])
      if (!entry) throw new ApiError(404, 'not_found', 'This entry does not exist.')
      const n = url.searchParams.has('revision') ? Number(url.searchParams.get('revision')) : entry.revision
      const rev = store.getRevision(entry.id, n)
      if (!rev) throw new ApiError(404, 'not_found', 'That revision does not exist.')
      return send(response, 200, {
        ...card(entry), shown_revision: rev.revision, revision_author: authorName(rev.author), revision_created_at: rev.created_at,
        body: rev.body, revisions: store.listRevisions(entry.id), responses: store.responsesForEntry(entry.id),
        saved: store.savedIds().includes(entry.id), project_name: store.getProject(entry.project)?.name ?? entry.project
      })
    }
    if (method === 'GET' && (m = /^\/previews\/([\w-]+)$/.exec(path))) {
      const preview = store.getPreview(m[1])
      if (!preview) throw new ApiError(404, 'not_found', 'This preview has expired or does not exist.')
      return send(response, 200, { id: preview.id, author: preview.author, author_name: authorName(preview.author), expires_at: preview.expires_at, body: preview.body, project_name: store.getProject(preview.body.project)?.name ?? preview.body.project })
    }
    if (method === 'POST' && (m = /^\/entries\/([\w-]+)\/responses$/.exec(path))) {
      const body = await readBody(request, 256 * 1024)
      const entry = store.getEntry(m[1])
      if (!entry) throw new ApiError(404, 'not_found', 'This entry does not exist.')
      const rev = store.getRevision(entry.id, Number(body.revision ?? entry.revision))
      const block = rev && findBlock(rev.body.blocks, body.block_id)
      if (!block || !interactiveBlocks([block]).length) throw new ApiError(400, 'validation_failed', 'That block does not take answers.')
      const { answers, score } = checkAnswers(block, body)
      const id = store.addResponse({ entryId: entry.id, revision: rev.revision, blockId: block.id, blockType: block.type, answers, score })
      return send(response, 201, store.getResponse(id))
    }
    throw new ApiError(404, 'not_found', `no route ${method} /app/api${path}`)
  }

  const server = createServer(async (request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff')
    response.setHeader('Referrer-Policy', 'no-referrer')
    const url = new URL(request.url, 'http://localhost')
    const path = url.pathname
    try {
      if (path === '/health') return send(response, 200, { status: 'ok', service: 'digest-panel' })
      if (path === '/mcp') { response.setHeader('Cache-Control', 'no-store'); return await mcp(request, response) }
      if (path.startsWith('/api/v2/')) { response.setHeader('Cache-Control', 'no-store'); return await agentApi(request, response, path.slice(7), url) }
      if (path.startsWith('/app/api/')) { response.setHeader('Cache-Control', 'no-store'); return await appApi(request, response, path.slice(8), url) }
      let m
      if ((m = /^\/app\/assets\/([\w-]+)$/.exec(path)) && request.method === 'GET') {
        requireOwner(request)
        const asset = store.getAsset(m[1])
        if (!asset) throw new ApiError(404, 'not_found', 'no such asset')
        response.writeHead(200, { 'Content-Type': asset.mime, 'Cache-Control': 'private, max-age=31536000, immutable', 'Content-Security-Policy': "default-src 'none'" })
        return response.end(readFileSync(store.assetPath(asset.id)))
      }
      const file = files.get(path)
      if (file && (request.method === 'GET' || request.method === 'HEAD')) {
        response.writeHead(200, {
          'Content-Type': file.type, 'Content-Security-Policy': CSP,
          'Cache-Control': path === '/sw.js' || path === '/' || path === '/index.html' ? 'no-cache' : 'no-cache, max-age=0'
        })
        return response.end(request.method === 'HEAD' ? undefined : file.body)
      }
      if (file) return send(response, 405, { error: 'method_not_allowed' }, { Allow: 'GET' })
      send(response, 404, { error: 'not_found' })
    } catch (error) {
      sendError(response, error)
    }
  })
  server.appVersion = version
  return server
}
