// Agent operations shared by the HTTP API, the MCP server and the CLI.
import { createHash } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import {
  GUIDE, describeComponent, findBlock, listComponents, validateEntry, BLOCK_TYPES
} from './catalog.mjs'

export const SCOPES = ['entries:write', 'entries:write:any', 'entries:read', 'responses:read']
export const MAX_ASSET_BYTES = 5 * 1024 * 1024

export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message)
    this.status = status
    this.code = code
    this.details = details
  }
}

const contentHash = (body) => createHash('sha256').update(JSON.stringify(body)).digest('hex')

function requireScope(author, scope) {
  if (!author.scopes.includes(scope)) throw new ApiError(403, 'forbidden', `this token lacks the ${scope} scope`)
}

const canProject = (author, project) => author.projects.includes('*') || author.projects.includes(project)

function requireProject(author, project) {
  if (!canProject(author, project)) throw new ApiError(403, 'forbidden', `this token cannot use project "${project}"`)
}

function canEdit(author, entry) {
  return entry.author === author.id || author.scopes.includes('entries:write:any')
}

function sniffImage(buffer) {
  if (buffer.length > 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png'
  if (buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg'
  if (buffer.length > 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'image/webp'
  return null
}

export function createOperations(store, { origin = '', basePath = '/' } = {}) {
  const entryUrl = (id) => `${origin}${basePath}#/entry/${id}`

  function check(author, input, { forWrite = true } = {}) {
    const result = validateEntry(input)
    const errors = [...result.errors]
    if (result.entry?.project) {
      if (!store.getProject(result.entry.project)) {
        const allowed = store.listProjects().map((p) => p.id).filter((id) => canProject(author, id))
        errors.push({ path: 'project', message: `unknown project; registered projects you can use: ${allowed.join(', ') || 'none'}` })
      } else if (forWrite && !canProject(author, result.entry.project)) {
        errors.push({ path: 'project', message: 'this token cannot publish to that project' })
      }
    }
    for (const asset of result.assets ?? []) {
      if (!store.getAsset(asset.id)) errors.push({ path: asset.path, message: `unknown asset "${asset.id}"; upload it with upload_asset first` })
    }
    return { ok: errors.length === 0, errors, warnings: result.warnings, entry: result.entry }
  }

  function failIfInvalid(result) {
    if (!result.ok) throw new ApiError(400, 'validation_failed', `the entry has ${result.errors.length} problem${result.errors.length === 1 ? '' : 's'}`, result.errors)
  }

  function entryForAgent(author, id) {
    const entry = store.getEntry(id)
    if (!entry || !canProject(author, entry.project)) throw new ApiError(404, 'not_found', `no entry "${id}"`)
    return entry
  }

  const ops = {
    getGuide(author) {
      return { ...GUIDE, you: { id: author.id, scopes: author.scopes, projects: author.projects }, components: BLOCK_TYPES }
    },

    listComponents: () => ({ components: listComponents() }),

    describeComponent(type) {
      const component = describeComponent(type)
      if (!component) throw new ApiError(404, 'not_found', `no component "${type}"; use list_components`)
      return component
    },

    listProjects(author) {
      return { projects: store.listProjects().filter((p) => canProject(author, p.id)).map((p) => ({ ...p, topics: store.projectTopics(p.id) })) }
    },

    validateEntry(author, { entry }) {
      const result = check(author, entry)
      return { ok: result.ok, errors: result.errors, warnings: result.warnings }
    },

    previewEntry(author, { entry }) {
      requireScope(author, 'entries:write')
      const result = check(author, entry)
      failIfInvalid(result)
      const id = store.createPreview(author.id, result.entry)
      const preview = store.getPreview(id)
      return { preview_id: id, url: `${origin}${basePath}#/preview/${id}`, expires_at: preview.expires_at, warnings: result.warnings }
    },

    publishEntry(author, { entry, base_revision }) {
      requireScope(author, 'entries:write')
      const result = check(author, entry)
      failIfInvalid(result)
      const body = result.entry
      const hash = contentHash(body)
      return store.transaction(() => {
        const existing = store.getEntryByKey(body.project, body.key)
        if (existing && !canEdit(author, existing)) {
          throw new ApiError(403, 'forbidden', `entry "${body.project}/${body.key}" belongs to ${existing.author}; choose another key`)
        }
        if (base_revision !== undefined && base_revision !== null) {
          const current = existing?.revision ?? 0
          if (base_revision !== current) throw new ApiError(409, 'conflict', `the entry is at revision ${current}, not ${base_revision}`, { current_revision: current })
        }
        if (existing && existing.status === 'published' && store.getRevision(existing.id, existing.revision)?.content_hash === hash) {
          return { id: existing.id, revision: existing.revision, url: entryUrl(existing.id), unchanged: true, warnings: result.warnings }
        }
        const written = store.writeRevision({ existing, body, author: author.id, contentHash: hash })
        return { id: written.id, revision: written.revision, url: entryUrl(written.id), created: !existing, warnings: result.warnings }
      })
    },

    appendToEntry(author, { id, blocks, base_revision }) {
      requireScope(author, 'entries:write')
      const entry = entryForAgent(author, id)
      if (!canEdit(author, entry)) throw new ApiError(403, 'forbidden', `entry belongs to ${entry.author}`)
      if (!Array.isArray(blocks) || blocks.length === 0) throw new ApiError(400, 'validation_failed', 'blocks must be a non-empty list', [{ path: 'blocks', message: 'must be a non-empty list' }])
      if (!Number.isInteger(base_revision)) throw new ApiError(400, 'validation_failed', 'base_revision is required', [{ path: 'base_revision', message: 'is required' }])
      const current = store.getRevision(entry.id, entry.revision).body
      const result = check(author, { ...current, blocks: [...current.blocks, ...blocks] })
      if (!result.ok) {
        const offset = current.blocks.length
        result.errors = result.errors.map((e) => ({ ...e, path: e.path.replace(/^blocks\[(\d+)\]/, (m, n) => `blocks[${Number(n) - offset}]`) }))
      }
      failIfInvalid(result)
      return store.transaction(() => {
        const fresh = store.getEntry(entry.id)
        if (fresh.revision !== base_revision) throw new ApiError(409, 'conflict', `the entry is at revision ${fresh.revision}, not ${base_revision}`, { current_revision: fresh.revision })
        const written = store.writeRevision({ existing: fresh, body: result.entry, author: author.id, contentHash: contentHash(result.entry) })
        return { id: written.id, revision: written.revision, url: entryUrl(written.id), warnings: result.warnings }
      })
    },

    retireEntry(author, { id, reason, superseded_by }) {
      requireScope(author, 'entries:write')
      const entry = entryForAgent(author, id)
      if (!canEdit(author, entry)) throw new ApiError(403, 'forbidden', `entry belongs to ${entry.author}`)
      if (typeof reason !== 'string' || !reason.trim() || reason.length > 300) throw new ApiError(400, 'validation_failed', 'reason is required', [{ path: 'reason', message: 'must be text of at most 300 characters' }])
      if (superseded_by !== undefined && superseded_by !== null && !store.getEntry(superseded_by)) {
        throw new ApiError(400, 'validation_failed', 'unknown superseded_by entry', [{ path: 'superseded_by', message: `no entry "${superseded_by}"` }])
      }
      store.retireEntry(entry.id, reason, superseded_by)
      return { id: entry.id, status: 'retired' }
    },

    uploadAsset(author, { filename, content_base64, alt }) {
      requireScope(author, 'entries:write')
      const errors = []
      if (typeof filename !== 'string' || !/^[\w.-]{1,100}$/.test(filename)) errors.push({ path: 'filename', message: 'must be a plain file name' })
      if (typeof alt !== 'string' || !alt.trim() || alt.length > 300) errors.push({ path: 'alt', message: 'is required text of at most 300 characters' })
      if (typeof content_base64 !== 'string' || !content_base64) errors.push({ path: 'content_base64', message: 'is required' })
      if (errors.length) throw new ApiError(400, 'validation_failed', 'invalid asset', errors)
      const buffer = Buffer.from(content_base64, 'base64')
      if (buffer.length > MAX_ASSET_BYTES) throw new ApiError(413, 'too_large', `images are limited to ${MAX_ASSET_BYTES} bytes`)
      const mime = sniffImage(buffer)
      if (!mime) throw new ApiError(400, 'validation_failed', 'unsupported image', [{ path: 'content_base64', message: 'must be a PNG, JPEG or WebP image' }])
      const id = store.addAsset({ author: author.id, filename, mime, size: buffer.length, alt })
      writeFileSync(store.assetPath(id), buffer)
      return { asset: id, mime, size: buffer.length }
    },

    listEntries(author, args = {}) {
      requireScope(author, 'entries:read')
      const limit = Math.min(Math.max(Number(args.limit) || 20, 1), 100)
      const offset = args.cursor ? Number(Buffer.from(String(args.cursor), 'base64url').toString()) || 0 : 0
      if (args.project && !canProject(author, args.project)) return { entries: [], next_cursor: null }
      const status = ['published', 'retired', 'any'].includes(args.status) ? args.status : 'published'
      const { entries, more } = store.listEntries({
        project: args.project, projects: author.projects.includes('*') ? undefined : author.projects,
        kind: args.kind, author: args.author, topic: args.topic, since: args.since, query: args.query, status, limit, offset
      })
      return {
        entries: entries.map((e) => ({ ...e, url: entryUrl(e.id) })),
        next_cursor: more ? Buffer.from(String(offset + limit)).toString('base64url') : null
      }
    },

    getEntry(author, { id, revision }) {
      requireScope(author, 'entries:read')
      const entry = entryForAgent(author, id)
      const n = revision === undefined ? entry.revision : Number(revision)
      const rev = store.getRevision(entry.id, n)
      if (!rev) throw new ApiError(404, 'not_found', `entry has no revision ${revision}`)
      return { ...entry, url: entryUrl(entry.id), revision: rev.revision, current_revision: entry.revision, entry: rev.body, revisions: store.listRevisions(entry.id) }
    },

    listResponses(author, { entry_id, since, unacknowledged_only, limit } = {}) {
      requireScope(author, 'responses:read')
      const responses = store.listResponses({ author: author.id, entryId: entry_id, since, unacknowledgedOnly: unacknowledged_only === true || unacknowledged_only === 'true', limit: Math.min(Number(limit) || 50, 200) })
      return {
        responses: responses.map((r) => {
          const entry = store.getEntry(r.entry_id)
          const block = findBlock(store.getRevision(r.entry_id, r.revision)?.body.blocks, r.block_id)
          return { ...r, entry: { id: entry.id, project: entry.project, key: entry.key, title: entry.title }, block_title: block?.title }
        })
      }
    },

    acknowledgeResponse(author, { response_id, note }) {
      requireScope(author, 'responses:read')
      const response = store.getResponse(response_id)
      const entry = response && store.getEntry(response.entry_id)
      if (!response || entry.author !== author.id) throw new ApiError(404, 'not_found', `no response "${response_id}"`)
      if (note !== undefined && (typeof note !== 'string' || note.length > 1000)) throw new ApiError(400, 'validation_failed', 'note must be text of at most 1000 characters', [{ path: 'note', message: 'must be text of at most 1000 characters' }])
      store.acknowledge(response.id, note, author.id)
      return { id: response.id, acknowledged: true }
    }
  }
  return ops
}
