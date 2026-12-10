#!/usr/bin/env node
// digest: the command-line client for Digest Panel, plus host-side admin commands.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'

const HELP = `digest — publish to Digest Panel

Client commands (need DIGEST_URL and DIGEST_TOKEN, or a saved login):
  digest login --url URL --token-file FILE   Save the server URL and token location
  digest guide                               Writing guide and your permissions
  digest components [TYPE]                   List block types, or describe one
  digest projects                            Projects you can publish to
  digest validate FILE                       Check an entry without saving it
  digest preview FILE                        Save a 24-hour private preview
  digest publish FILE [--base N]             Publish (same project and key makes a new revision)
  digest append ID FILE --base N             Add blocks from FILE (a list, or { "blocks": [...] })
  digest retire ID --reason TEXT [--by ID]   Remove an entry from the feed
  digest asset upload FILE --alt TEXT        Upload a PNG, JPEG or WebP image
  digest entries [--project P] [--kind K] [--query Q]
  digest get ID [--revision N]
  digest responses [--entry ID] [--since ISO] [--unacked]
  digest ack RESPONSE_ID [--note TEXT]

Admin commands (run on the host; use DIGEST_DATA_DIR or DIGEST_CONFIG_FILE):
  digest admin add-project ID NAME [--description TEXT]
  digest admin add-author ID [--name NAME] [--projects a,b|*] [--scopes s1,s2]   Prints the token once
  digest admin rotate-token ID
  digest admin set-access ID [--projects a,b|*] [--scopes s1,s2]
  digest admin remove-author ID
  digest admin list
  digest admin hash-password                 Reads a password on standard input
  digest admin backup FILE                   Writes a consistent copy of the database

Add --json for machine-readable output. Exit code 1 means a validation error, conflict or failure.`

function parseArgs(argv) {
  const positional = []
  const flags = {}
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg.startsWith('--')) {
      const name = arg.slice(2)
      const next = argv[i + 1]
      if (next === undefined || next.startsWith('--')) flags[name] = true
      else { flags[name] = next; i++ }
    } else positional.push(arg)
  }
  return { positional, flags }
}

const configPath = join(process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config'), 'digest', 'config.json')

function clientConfig() {
  let saved = {}
  if (existsSync(configPath)) saved = JSON.parse(readFileSync(configPath, 'utf8'))
  const url = (process.env.DIGEST_URL ?? saved.url ?? '').replace(/\/$/, '')
  let token = process.env.DIGEST_TOKEN
  if (!token && saved.token_file) token = readFileSync(saved.token_file, 'utf8').trim()
  if (!url || !token) throw new Error('Set DIGEST_URL and DIGEST_TOKEN, or run digest login first.')
  return { url, token }
}

async function call(method, path, body, headers = {}) {
  const { url, token } = clientConfig()
  const response = await fetch(`${url}/api/v2${path}`, {
    method, headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined
  })
  const data = await response.json().catch(() => ({}))
  return { ok: response.ok, status: response.status, data }
}

const readJson = (file) => JSON.parse(readFileSync(resolve(file), 'utf8'))

function print(result, json, human) {
  if (json) { console.log(JSON.stringify(result.data ?? result, null, 2)); return }
  if (result.ok === false) {
    console.error(`Error ${result.status}: ${result.data.message ?? result.data.error}`)
    for (const d of Array.isArray(result.data.details) ? result.data.details : []) console.error(`  ${d.path || '(entry)'}: ${d.message}`)
    return
  }
  human(result.data)
}

function warnings(data) {
  for (const w of data.warnings ?? []) console.log(`  warning ${w.path || '(entry)'}: ${w.message}`)
}

async function client(command, positional, flags) {
  const json = Boolean(flags.json)
  let result
  switch (command) {
    case 'login': {
      if (!flags.url || !flags['token-file']) throw new Error('Usage: digest login --url URL --token-file FILE')
      mkdirSync(dirname(configPath), { recursive: true })
      writeFileSync(configPath, JSON.stringify({ url: flags.url, token_file: resolve(flags['token-file']) }, null, 2), { mode: 0o600 })
      console.log(`Saved to ${configPath}`)
      return true
    }
    case 'guide':
      result = await call('GET', '/guide')
      print(result, json, (d) => { console.log(d.summary); d.rules.forEach((r) => console.log(`- ${r}`)); console.log(`You are ${d.you.id}; projects: ${d.you.projects.join(', ')}`) })
      break
    case 'components':
      result = await call('GET', positional[0] ? `/components/${positional[0]}` : '/components')
      print(result, json, (d) => {
        if (d.components) d.components.forEach((c) => console.log(`${c.type.padEnd(11)} ${c.category.padEnd(12)} ${c.summary}`))
        else { console.log(`${d.type}: ${d.summary}`); for (const [k, v] of Object.entries(d.fields)) console.log(`  ${k}: ${v}`); console.log('Example:'); console.log(JSON.stringify(d.example, null, 2)); console.log(`Tip: ${d.tips}`) }
      })
      break
    case 'projects':
      result = await call('GET', '/projects')
      print(result, json, (d) => d.projects.forEach((p) => console.log(`${p.id.padEnd(20)} ${p.name}`)))
      break
    case 'validate':
      result = await call('POST', '/entries/validate', readJson(positional[0]))
      if (result.ok && !result.data.ok) result = { ok: false, status: 400, data: { message: 'the entry has problems', details: result.data.errors } }
      print(result, json, (d) => { console.log('Valid.'); warnings(d) })
      break
    case 'preview':
      result = await call('POST', '/entries/preview', readJson(positional[0]))
      print(result, json, (d) => { console.log(`Preview: ${d.url} (until ${d.expires_at})`); warnings(d) })
      break
    case 'publish': {
      const entry = readJson(positional[0])
      if (!entry.project || !entry.key) throw new Error('The entry needs project and key.')
      result = await call('PUT', `/projects/${entry.project}/entries/${entry.key}`, entry, flags.base ? { 'If-Match': String(flags.base) } : {})
      print(result, json, (d) => { console.log(`${d.unchanged ? 'Unchanged' : d.created ? 'Published' : 'Revised'}: ${d.id} revision ${d.revision} ${d.url}`); warnings(d) })
      break
    }
    case 'append': {
      const data = readJson(positional[1])
      result = await call('POST', `/entries/${positional[0]}/append`, { blocks: Array.isArray(data) ? data : data.blocks, base_revision: Number(flags.base) })
      print(result, json, (d) => { console.log(`Appended: ${d.id} revision ${d.revision}`); warnings(d) })
      break
    }
    case 'retire':
      result = await call('POST', `/entries/${positional[0]}/retire`, { reason: flags.reason, superseded_by: flags.by })
      print(result, json, (d) => console.log(`Retired ${d.id}`))
      break
    case 'asset': {
      if (positional[0] !== 'upload' || !positional[1]) throw new Error('Usage: digest asset upload FILE --alt TEXT')
      const file = resolve(positional[1])
      result = await call('POST', '/assets', { filename: basename(file).replace(/[^\w.-]/g, '-'), content_base64: readFileSync(file).toString('base64'), alt: flags.alt })
      print(result, json, (d) => console.log(`Asset ${d.asset} (${d.mime}, ${d.size} bytes)`))
      break
    }
    case 'entries': {
      const params = new URLSearchParams()
      for (const k of ['project', 'kind', 'author', 'topic', 'status', 'since', 'query', 'limit', 'cursor']) if (flags[k]) params.set(k, flags[k])
      result = await call('GET', `/entries?${params}`)
      print(result, json, (d) => { if (!d.entries.length) console.log('No entries.'); d.entries.forEach((e) => console.log(`${e.id}  r${e.revision}  ${e.project}/${e.key}  ${e.kind.padEnd(9)} ${e.title}`)); if (d.next_cursor) console.log(`More: --cursor ${d.next_cursor}`) })
      break
    }
    case 'get':
      result = await call('GET', flags.revision ? `/entries/${positional[0]}/revisions/${flags.revision}` : `/entries/${positional[0]}`)
      print(result, true, () => {})
      return result.ok
    case 'responses': {
      const params = new URLSearchParams()
      if (flags.entry) params.set('entry_id', flags.entry)
      if (flags.since) params.set('since', flags.since)
      if (flags.unacked) params.set('unacknowledged_only', 'true')
      result = await call('GET', `/responses?${params}`)
      print(result, json, (d) => { if (!d.responses.length) console.log('No responses.'); d.responses.forEach((r) => console.log(`${r.id}  ${r.submitted_at}  ${r.entry.title} / ${r.block_id}${r.acknowledged ? '  (acknowledged)' : ''}\n  ${JSON.stringify(r.answers)}`)) })
      break
    }
    case 'ack':
      result = await call('POST', `/responses/${positional[0]}/ack`, { note: typeof flags.note === 'string' ? flags.note : undefined })
      print(result, json, () => console.log('Acknowledged.'))
      break
    default:
      console.log(HELP)
      return command === undefined || command === 'help'
  }
  return result.ok
}

async function admin(command, positional, flags) {
  if (command === 'hash-password') {
    const { hashPassword } = await import('../src/auth.mjs')
    let password = ''
    process.stdin.setEncoding('utf8')
    for await (const chunk of process.stdin) password += chunk
    console.log(await hashPassword(password.replace(/\r?\n$/, '')))
    return true
  }
  const { loadConfig } = await import('../server.mjs')
  const { openStore } = await import('../src/store.mjs')
  const { SCOPES } = await import('../src/operations.mjs')
  const store = openStore(loadConfig().dataDir)
  const list = (value, fallback) => (typeof value === 'string' ? value.split(',').map((s) => s.trim()).filter(Boolean) : fallback)
  const scopes = list(flags.scopes, ['entries:write', 'entries:read', 'responses:read'])
  const bad = scopes.filter((s) => !SCOPES.includes(s))
  if (bad.length) throw new Error(`Unknown scopes: ${bad.join(', ')}. Valid: ${SCOPES.join(', ')}`)
  const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
  switch (command) {
    case 'add-project':
      if (!slug.test(positional[0] ?? '') || !positional[1]) throw new Error('Usage: digest admin add-project ID NAME (ID in lowercase-with-hyphens)')
      store.upsertProject(positional[0], positional[1], typeof flags.description === 'string' ? flags.description : '')
      console.log(`Project ${positional[0]} saved.`)
      return true
    case 'add-author': {
      if (!slug.test(positional[0] ?? '')) throw new Error('Usage: digest admin add-author ID (lowercase-with-hyphens)')
      if (store.getAuthor(positional[0])) throw new Error('That author exists. Use rotate-token or set-access.')
      const token = store.createAuthor({ id: positional[0], name: typeof flags.name === 'string' ? flags.name : positional[0], scopes, projects: list(flags.projects, ['*']) })
      console.log(token)
      console.error('Store this token in the agent\'s secret settings. It is not shown again.')
      return true
    }
    case 'rotate-token': {
      const token = store.rotateToken(positional[0])
      if (!token) throw new Error('No such author.')
      console.log(token)
      return true
    }
    case 'set-access': {
      const author = store.updateAuthor(positional[0], { scopes: flags.scopes ? scopes : undefined, projects: list(flags.projects, undefined) })
      if (!author) throw new Error('No such author.')
      console.log(`${author.id}: scopes ${author.scopes.join(', ')}; projects ${author.projects.join(', ')}`)
      return true
    }
    case 'remove-author':
      if (!store.removeAuthor(positional[0])) throw new Error('No such author.')
      console.log('Removed. Its entries stay.')
      return true
    case 'list':
      console.log('Projects:')
      store.listProjects().forEach((p) => console.log(`  ${p.id.padEnd(20)} ${p.name}`))
      console.log('Authors:')
      store.listAuthors().forEach((a) => console.log(`  ${a.id.padEnd(20)} ${a.scopes.join(',')}  projects: ${a.projects.join(',')}`))
      return true
    case 'backup':
      if (!positional[0]) throw new Error('Usage: digest admin backup FILE')
      store.backup(resolve(positional[0]))
      console.log(`Database copied to ${resolve(positional[0])}. Back up the assets folder too: ${join(store.dataDir, 'assets')}`)
      return true
    default:
      console.log(HELP)
      return false
  }
}

const { positional, flags } = parseArgs(process.argv.slice(2))
const [command, ...rest] = positional
try {
  const ok = command === 'admin' ? await admin(rest[0], rest.slice(1), flags) : await client(command, rest, flags)
  if (!ok) process.exitCode = 1
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
