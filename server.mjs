import { mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { ownerAuth } from './src/auth.mjs'
import { createDigestServer } from './src/http.mjs'
import { createOperations } from './src/operations.mjs'
import { openStore } from './src/store.mjs'

const loopback = ['127.0.0.1', 'localhost', '::1']

// Reads settings from the environment, or from the JSON file named by DIGEST_CONFIG_FILE.
export function loadConfig(env = process.env) {
  let file = {}
  if (env.DIGEST_CONFIG_FILE) file = JSON.parse(readFileSync(env.DIGEST_CONFIG_FILE, 'utf8'))
  const get = (name) => env[name] ?? file[name]
  const port = Number(get('PORT') ?? 4173)
  const host = get('DIGEST_HOST') ?? '127.0.0.1'
  const originSetting = get('DIGEST_ORIGIN') ?? `http://127.0.0.1:${port}`
  const basePathSetting = get('DIGEST_BASE_PATH') ?? '/'
  if (typeof basePathSetting !== 'string' || !/^\/(?:[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*\/?)?$/.test(basePathSetting)) {
    throw new Error('DIGEST_BASE_PATH must be / or a path of letters, numbers, hyphens and underscores.')
  }
  const basePath = basePathSetting.endsWith('/') ? basePathSetting : basePathSetting + '/'
  const url = new URL(originSetting)
  if (!/^https?:\/\/[^/?#\\]+\/?$/i.test(originSetting) || url.username || url.password) {
    throw new Error('DIGEST_ORIGIN must contain only the scheme and host. Use DIGEST_BASE_PATH for the path.')
  }
  let refUrls = get('DIGEST_REF_URLS') ?? {}
  if (typeof refUrls === 'string') refUrls = JSON.parse(refUrls)
  const config = {
    port, host, origin: url.origin, basePath,
    dataDir: resolve(get('DIGEST_DATA_DIR') ?? fileURLToPath(new URL('./data/', import.meta.url))),
    passwordHash: get('DIGEST_OWNER_PASSWORD_HASH'),
    sessionSecret: get('DIGEST_SESSION_SECRET'),
    ownerName: get('DIGEST_OWNER_NAME') ?? '',
    refUrls: { github: 'https://github.com/{repo}/issues/{number}', ...refUrls }
  }
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback.includes(url.hostname.replace(/^\[|\]$/g, '')))) {
    throw new Error('DIGEST_ORIGIN must be an https origin, or an http loopback origin for local use.')
  }
  if (!config.passwordHash && !loopback.includes(host)) {
    throw new Error('Set DIGEST_OWNER_PASSWORD_HASH and DIGEST_SESSION_SECRET before listening on a non-loopback address.')
  }
  return config
}

// Fills a fresh store with a demo project, an agent and the example entries.
export function seedDemo(store) {
  store.upsertProject('digest-panel', 'Digest Panel', 'The reading app itself')
  store.upsertProject('garden', 'Garden', 'An example life project')
  store.createAuthor({ id: 'example-agent', name: 'Example Agent', scopes: ['entries:write', 'entries:read', 'responses:read'], projects: ['*'] })
  const author = store.getAuthor('example-agent')
  const ops = createOperations(store)
  const dir = fileURLToPath(new URL('./examples/', import.meta.url))
  for (const name of readdirSync(dir).filter((n) => n.endsWith('.json')).sort()) {
    ops.publishEntry(author, { entry: JSON.parse(readFileSync(join(dir, name), 'utf8')) })
  }
}

export function start({ env = process.env, demo = false } = {}) {
  const config = loadConfig(env)
  if (demo) {
    config.dataDir = mkdtempSync(join(tmpdir(), 'digest-demo-'))
    config.passwordHash = undefined
    if (!loopback.includes(config.host)) throw new Error('Demo mode only listens on a loopback address.')
  }
  const store = openStore(config.dataDir)
  if (demo) seedDemo(store)
  const auth = ownerAuth({ passwordHash: config.passwordHash, sessionSecret: config.sessionSecret, secure: config.origin.startsWith('https:'), cookiePath: config.basePath })
  const server = createDigestServer({ store, config, auth })
  server.listen(config.port, config.host, () => {
    console.log(`Digest Panel is listening on http://${config.host}:${server.address().port}${demo ? ' with demo data' : ''}`)
    if (!auth) console.log('No owner password is set, so the reading app is open to anyone who can reach this loopback address.')
  })
  return { server, store, config }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    start({ demo: process.argv.includes('--demo') })
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
