// A minimal MCP server over Streamable HTTP (JSON responses, no server-sent events).
import { ApiError } from './operations.mjs'

const PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05']
const entrySchema = { type: 'object', description: 'A digest/v2 entry: format, key, project, kind, title, summary, blocks, sources and optional topics, priority and refs. Call get_guide and describe_component for details.' }

export const TOOLS = [
  { name: 'get_guide', description: 'How to write good entries, the entry kinds, size limits and your own permissions. Call this first.', inputSchema: { type: 'object', properties: {} }, readOnly: true, run: (ops, a) => ops.getGuide(a) },
  { name: 'list_components', description: 'Every block type with a one-line description.', inputSchema: { type: 'object', properties: {} }, readOnly: true, run: (ops) => ops.listComponents() },
  { name: 'describe_component', description: 'One block type\'s fields, a full example and writing tips.', inputSchema: { type: 'object', properties: { type: { type: 'string' } }, required: ['type'] }, readOnly: true, run: (ops, a, args) => ops.describeComponent(args.type) },
  { name: 'list_projects', description: 'Registered projects you can publish to, with the topics already used.', inputSchema: { type: 'object', properties: {} }, readOnly: true, run: (ops, a) => ops.listProjects(a) },
  { name: 'validate_entry', description: 'Check an entry without saving it. Returns errors and warnings with JSON paths.', inputSchema: { type: 'object', properties: { entry: entrySchema }, required: ['entry'] }, readOnly: true, run: (ops, a, args) => ops.validateEntry(a, args) },
  { name: 'preview_entry', description: 'Validate and save a private preview the reader can open for 24 hours. Does not appear in the feed.', inputSchema: { type: 'object', properties: { entry: entrySchema }, required: ['entry'] }, run: (ops, a, args) => ops.previewEntry(a, args) },
  { name: 'publish_entry', description: 'Create an entry, or a new revision of the entry with the same project and key. Identical content is a no-op, so retries are safe. Pass base_revision to fail on a conflicting publish.', inputSchema: { type: 'object', properties: { entry: entrySchema, base_revision: { type: 'integer' } }, required: ['entry'] }, run: (ops, a, args) => ops.publishEntry(a, args) },
  { name: 'append_to_entry', description: 'Add blocks to the end of one of your entries as a new revision. For running notes and logs.', inputSchema: { type: 'object', properties: { id: { type: 'string' }, blocks: { type: 'array', items: { type: 'object' } }, base_revision: { type: 'integer' } }, required: ['id', 'blocks', 'base_revision'] }, run: (ops, a, args) => ops.appendToEntry(a, args) },
  { name: 'retire_entry', description: 'Remove one of your entries from the feed. It stays reachable by link and search.', inputSchema: { type: 'object', properties: { id: { type: 'string' }, reason: { type: 'string' }, superseded_by: { type: 'string' } }, required: ['id', 'reason'] }, run: (ops, a, args) => ops.retireEntry(a, args) },
  { name: 'upload_asset', description: 'Upload a PNG, JPEG or WebP image (at most 5 MB) for an image or options block. Returns an asset id.', inputSchema: { type: 'object', properties: { filename: { type: 'string' }, content_base64: { type: 'string' }, alt: { type: 'string' } }, required: ['filename', 'content_base64', 'alt'] }, run: (ops, a, args) => ops.uploadAsset(a, args) },
  { name: 'list_entries', description: 'Feed metadata, newest first. Filters: project, kind, author, topic, status (published, retired, any), since (ISO time), query.', inputSchema: { type: 'object', properties: { project: { type: 'string' }, kind: { type: 'string' }, author: { type: 'string' }, topic: { type: 'string' }, status: { type: 'string' }, since: { type: 'string' }, query: { type: 'string' }, limit: { type: 'integer' }, cursor: { type: 'string' } } }, readOnly: true, run: (ops, a, args) => ops.listEntries(a, args) },
  { name: 'get_entry', description: 'One entry in full, at its latest or a given revision.', inputSchema: { type: 'object', properties: { id: { type: 'string' }, revision: { type: 'integer' } }, required: ['id'] }, readOnly: true, run: (ops, a, args) => ops.getEntry(a, args) },
  { name: 'list_responses', description: 'The reader\'s answers to forms, quizzes and options blocks in your entries.', inputSchema: { type: 'object', properties: { entry_id: { type: 'string' }, since: { type: 'string' }, unacknowledged_only: { type: 'boolean' }, limit: { type: 'integer' } } }, readOnly: true, run: (ops, a, args) => ops.listResponses(a, args) },
  { name: 'acknowledge_response', description: 'Mark a response handled. The note appears under the reader\'s answer.', inputSchema: { type: 'object', properties: { response_id: { type: 'string' }, note: { type: 'string' } }, required: ['response_id'] }, run: (ops, a, args) => ops.acknowledgeResponse(a, args) }
]

const byName = new Map(TOOLS.map((t) => [t.name, t]))

function toolResult(value) {
  return { content: [{ type: 'text', text: JSON.stringify(value, null, 2) }], structuredContent: value }
}

function toolError(error) {
  const body = { error: error.code ?? 'error', message: error.message, details: error.details }
  return { content: [{ type: 'text', text: JSON.stringify(body, null, 2) }], structuredContent: body, isError: true }
}

export function handleRpc(message, { ops, author }) {
  const { id, method, params } = message ?? {}
  const reply = (result) => ({ jsonrpc: '2.0', id, result })
  const fail = (code, msg) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message: msg } })
  if (message?.jsonrpc !== '2.0' || typeof method !== 'string') return fail(-32600, 'Invalid request')
  const isNotification = id === undefined
  switch (method) {
    case 'initialize': {
      const requested = params?.protocolVersion
      return reply({
        protocolVersion: PROTOCOLS.includes(requested) ? requested : PROTOCOLS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'digest-panel', version: '2.0.0' },
        instructions: 'Publish rich entries to the reader\'s Digest Panel. Call get_guide first, then describe_component for each block type you use. Validate before you publish.'
      })
    }
    case 'ping':
      return reply({})
    case 'tools/list':
      return reply({
        tools: TOOLS.map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema, annotations: { readOnlyHint: Boolean(t.readOnly) } }))
      })
    case 'tools/call': {
      const tool = byName.get(params?.name)
      if (!tool) return fail(-32602, `Unknown tool: ${params?.name}`)
      try {
        return reply(toolResult(tool.run(ops, author, params.arguments ?? {})))
      } catch (error) {
        if (error instanceof ApiError) return reply(toolError(error))
        throw error
      }
    }
    default:
      if (isNotification) return null
      return fail(-32601, `Method not found: ${method}`)
  }
}
