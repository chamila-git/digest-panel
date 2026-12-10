import { createHash, randomBytes } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS authors (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE,
  scopes TEXT NOT NULL, projects TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS entries (
  id TEXT PRIMARY KEY, project TEXT NOT NULL, key TEXT NOT NULL, kind TEXT NOT NULL,
  title TEXT NOT NULL, summary TEXT NOT NULL, topics TEXT NOT NULL, priority TEXT NOT NULL,
  author TEXT NOT NULL, status TEXT NOT NULL, revision INTEGER NOT NULL,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  retired_reason TEXT, superseded_by TEXT,
  UNIQUE (project, key)
);
CREATE INDEX IF NOT EXISTS entries_feed ON entries (status, updated_at);
CREATE TABLE IF NOT EXISTS revisions (
  entry_id TEXT NOT NULL, revision INTEGER NOT NULL, body TEXT NOT NULL, content_hash TEXT NOT NULL,
  author TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (entry_id, revision)
);
CREATE TABLE IF NOT EXISTS previews (
  id TEXT PRIMARY KEY, author TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS assets (
  id TEXT PRIMARY KEY, author TEXT NOT NULL, filename TEXT NOT NULL, mime TEXT NOT NULL,
  size INTEGER NOT NULL, alt TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS responses (
  id TEXT PRIMARY KEY, entry_id TEXT NOT NULL, revision INTEGER NOT NULL, block_id TEXT NOT NULL,
  block_type TEXT NOT NULL, answers TEXT NOT NULL, score TEXT, submitted_at TEXT NOT NULL,
  ack_at TEXT, ack_note TEXT, ack_by TEXT
);
CREATE INDEX IF NOT EXISTS responses_entry ON responses (entry_id, block_id);
CREATE TABLE IF NOT EXISTS saved (entry_id TEXT PRIMARY KEY, saved_at TEXT NOT NULL);
`

export const hashToken = (token) => createHash('sha256').update(token).digest('hex')
export const newId = (prefix) => `${prefix}_${randomBytes(9).toString('base64url')}`
export const now = () => new Date().toISOString()
const json = (value) => JSON.stringify(value)
const parse = (value, fallback = null) => (value == null ? fallback : JSON.parse(value))

export function openStore(dataDir) {
  let path = ':memory:'
  if (dataDir) {
    mkdirSync(join(dataDir, 'assets'), { recursive: true })
    path = join(dataDir, 'digest.sqlite3')
  }
  const db = new DatabaseSync(path)
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;')
  db.exec(SCHEMA)

  const one = (sql, ...args) => db.prepare(sql).get(...args)
  const all = (sql, ...args) => db.prepare(sql).all(...args)
  const run = (sql, ...args) => db.prepare(sql).run(...args)

  function transaction(fn) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = fn()
      db.exec('COMMIT')
      return result
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  function bump() {
    const current = Number(one("SELECT value FROM meta WHERE key = 'feed_version'")?.value ?? 0)
    run("INSERT INTO meta (key, value) VALUES ('feed_version', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value", String(current + 1))
  }

  const toAuthor = (row) => row && { id: row.id, name: row.name, scopes: parse(row.scopes, []), projects: parse(row.projects, []), created_at: row.created_at }
  const toEntry = (row) => row && {
    id: row.id, project: row.project, key: row.key, kind: row.kind, title: row.title, summary: row.summary,
    topics: parse(row.topics, []), priority: row.priority, author: row.author, status: row.status,
    revision: row.revision, created_at: row.created_at, updated_at: row.updated_at,
    retired_reason: row.retired_reason ?? undefined, superseded_by: row.superseded_by ?? undefined
  }
  const toResponse = (row) => row && {
    id: row.id, entry_id: row.entry_id, revision: row.revision, block_id: row.block_id, block_type: row.block_type,
    answers: parse(row.answers, {}), score: parse(row.score), submitted_at: row.submitted_at,
    acknowledged: row.ack_at ? { at: row.ack_at, note: row.ack_note ?? '', by: row.ack_by } : null
  }

  return {
    db,
    path,
    dataDir,
    transaction,
    feedVersion: () => Number(one("SELECT value FROM meta WHERE key = 'feed_version'")?.value ?? 0),
    bump,

    // Projects
    listProjects: () => all('SELECT id, name, description FROM projects ORDER BY name'),
    getProject: (id) => one('SELECT id, name, description FROM projects WHERE id = ?', id),
    upsertProject(id, name, description = '') {
      run(`INSERT INTO projects (id, name, description, created_at) VALUES (?, ?, ?, ?)
        ON CONFLICT (id) DO UPDATE SET name = excluded.name, description = excluded.description`, id, name, description, now())
      bump()
    },
    projectTopics: (id) => [...new Set(all("SELECT topics FROM entries WHERE project = ? AND status = 'published'", id).flatMap((r) => parse(r.topics, [])))].sort(),

    // Authors
    createAuthor({ id, name, scopes, projects }) {
      const token = `dp_${randomBytes(32).toString('base64url')}`
      run('INSERT INTO authors (id, name, token_hash, scopes, projects, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        id, name ?? id, hashToken(token), json(scopes), json(projects), now())
      return token
    },
    rotateToken(id) {
      const token = `dp_${randomBytes(32).toString('base64url')}`
      const result = run('UPDATE authors SET token_hash = ? WHERE id = ?', hashToken(token), id)
      return result.changes ? token : null
    },
    updateAuthor(id, { scopes, projects, name }) {
      const current = toAuthor(one('SELECT * FROM authors WHERE id = ?', id))
      if (!current) return null
      run('UPDATE authors SET scopes = ?, projects = ?, name = ? WHERE id = ?', json(scopes ?? current.scopes), json(projects ?? current.projects), name ?? current.name, id)
      return toAuthor(one('SELECT * FROM authors WHERE id = ?', id))
    },
    removeAuthor: (id) => run('DELETE FROM authors WHERE id = ?', id).changes > 0,
    listAuthors: () => all('SELECT * FROM authors ORDER BY id').map(toAuthor),
    getAuthor: (id) => toAuthor(one('SELECT * FROM authors WHERE id = ?', id)),
    authorByToken: (token) => toAuthor(one('SELECT * FROM authors WHERE token_hash = ?', hashToken(token))),

    // Entries
    getEntry: (id) => toEntry(one('SELECT * FROM entries WHERE id = ?', id)),
    getEntryByKey: (project, key) => toEntry(one('SELECT * FROM entries WHERE project = ? AND key = ?', project, key)),
    getRevision(entryId, revision) {
      const row = one('SELECT * FROM revisions WHERE entry_id = ? AND revision = ?', entryId, revision)
      return row && { revision: row.revision, body: parse(row.body), content_hash: row.content_hash, author: row.author, created_at: row.created_at }
    },
    listRevisions: (entryId) => all('SELECT revision, author, created_at FROM revisions WHERE entry_id = ? ORDER BY revision DESC', entryId),

    // Writes a new revision, creating the entry when needed. Call inside a transaction.
    writeRevision({ existing, body, author, contentHash }) {
      const time = now()
      const fields = [body.kind, body.title, body.summary, json(body.topics), body.priority]
      let id, revision
      if (!existing) {
        id = newId('e')
        revision = 1
        run(`INSERT INTO entries (id, project, key, kind, title, summary, topics, priority, author, status, revision, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', 1, ?, ?)`, id, body.project, body.key, ...fields, author, time, time)
      } else {
        id = existing.id
        revision = existing.revision + 1
        run(`UPDATE entries SET kind = ?, title = ?, summary = ?, topics = ?, priority = ?, status = 'published', revision = ?,
          updated_at = ?, retired_reason = NULL, superseded_by = NULL WHERE id = ?`, ...fields, revision, time, id)
      }
      run('INSERT INTO revisions (entry_id, revision, body, content_hash, author, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        id, revision, json(body), contentHash, author, time)
      bump()
      return { id, revision }
    },
    retireEntry(id, reason, supersededBy) {
      run("UPDATE entries SET status = 'retired', retired_reason = ?, superseded_by = ?, updated_at = ? WHERE id = ?", reason, supersededBy ?? null, now(), id)
      bump()
    },
    listEntries({ project, projects, kind, author, topic, status = 'published', since, query, limit = 20, offset = 0, ids } = {}) {
      const where = []
      const args = []
      if (status !== 'any') { where.push('status = ?'); args.push(status) }
      if (project) { where.push('project = ?'); args.push(project) }
      if (projects) { where.push(`project IN (${projects.map(() => '?').join(',') || "''"})`); args.push(...projects) }
      if (kind) { where.push('kind = ?'); args.push(kind) }
      if (author) { where.push('author = ?'); args.push(author) }
      if (since) { where.push('updated_at >= ?'); args.push(since) }
      if (topic) { where.push('EXISTS (SELECT 1 FROM json_each(entries.topics) WHERE value = ?)'); args.push(topic) }
      if (ids) { where.push(`id IN (${ids.map(() => '?').join(',') || "''"})`); args.push(...ids) }
      if (query) {
        where.push("(title LIKE ? ESCAPE '\\' OR summary LIKE ? ESCAPE '\\' OR id IN (SELECT entry_id FROM revisions r WHERE r.revision = (SELECT revision FROM entries e2 WHERE e2.id = r.entry_id) AND r.body LIKE ? ESCAPE '\\'))")
        const like = `%${query.replace(/[\\%_]/g, (m) => '\\' + m)}%`
        args.push(like, like, like)
      }
      const sql = `SELECT * FROM entries ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY updated_at DESC, id DESC LIMIT ? OFFSET ?`
      const rows = all(sql, ...args, limit + 1, offset)
      return { entries: rows.slice(0, limit).map(toEntry), more: rows.length > limit }
    },

    // Previews
    createPreview(author, body) {
      const id = newId('p')
      const time = new Date()
      run('DELETE FROM previews WHERE expires_at < ?', time.toISOString())
      run('INSERT INTO previews (id, author, body, created_at, expires_at) VALUES (?, ?, ?, ?, ?)',
        id, author, json(body), time.toISOString(), new Date(time.getTime() + 24 * 3600 * 1000).toISOString())
      return id
    },
    getPreview(id) {
      const row = one('SELECT * FROM previews WHERE id = ? AND expires_at >= ?', id, now())
      return row && { id: row.id, author: row.author, body: parse(row.body), created_at: row.created_at, expires_at: row.expires_at }
    },

    // Assets
    addAsset({ author, filename, mime, size, alt }) {
      const id = newId('a')
      run('INSERT INTO assets (id, author, filename, mime, size, alt, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', id, author, filename, mime, size, alt, now())
      return id
    },
    getAsset: (id) => one('SELECT * FROM assets WHERE id = ?', id),
    assetPath: (id) => join(dataDir, 'assets', id),

    // Responses
    addResponse({ entryId, revision, blockId, blockType, answers, score }) {
      const id = newId('r')
      run('INSERT INTO responses (id, entry_id, revision, block_id, block_type, answers, score, submitted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        id, entryId, revision, blockId, blockType, json(answers), score ? json(score) : null, now())
      bump()
      return id
    },
    getResponse: (id) => toResponse(one('SELECT * FROM responses WHERE id = ?', id)),
    responsesForEntry: (entryId) => all('SELECT * FROM responses WHERE entry_id = ? ORDER BY submitted_at DESC', entryId).map(toResponse),
    listResponses({ author, entryId, since, unacknowledgedOnly, limit = 50 }) {
      const where = ['e.author = ?']
      const args = [author]
      if (entryId) { where.push('r.entry_id = ?'); args.push(entryId) }
      if (since) { where.push('r.submitted_at >= ?'); args.push(since) }
      if (unacknowledgedOnly) where.push('r.ack_at IS NULL')
      return all(`SELECT r.* FROM responses r JOIN entries e ON e.id = r.entry_id WHERE ${where.join(' AND ')} ORDER BY r.submitted_at DESC LIMIT ?`, ...args, limit).map(toResponse)
    },
    acknowledge(id, note, by) {
      run('UPDATE responses SET ack_at = ?, ack_note = ?, ack_by = ? WHERE id = ?', now(), note ?? '', by, id)
      bump()
    },

    // Saved entries (owner bookmarks)
    setSaved(entryId, saved) {
      if (saved) run('INSERT OR IGNORE INTO saved (entry_id, saved_at) VALUES (?, ?)', entryId, now())
      else run('DELETE FROM saved WHERE entry_id = ?', entryId)
    },
    savedIds: () => all('SELECT entry_id FROM saved ORDER BY saved_at DESC').map((r) => r.entry_id),

    backup(file) { db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`) },
    close: () => db.close()
  }
}
