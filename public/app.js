import { el, svg, icon, fmtTime, initials, avatarColor } from './dom.js'
import { renderBlocks } from './render.js'

const main = document.getElementById('main')
const nav = document.getElementById('nav')
const toast = document.getElementById('toast')
const appUrl = (path) => new URL(path, import.meta.url).href
const assetUrl = (asset) => appUrl(`app/assets/${encodeURIComponent(asset)}`)
const session = { name: '', refUrls: {}, app: null, feed: null }

class HttpError extends Error {
  constructor(status, body) {
    super(body?.message ?? `Request failed (${status})`)
    this.status = status
    this.details = body?.details
  }
}

async function api(path, { method = 'GET', body } = {}) {
  const response = await fetch(appUrl(`app/api${path}`), {
    method, credentials: 'same-origin',
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined
  })
  const data = await response.json().catch(() => ({}))
  if (response.status === 401 && path !== '/login') { location.hash = '#/login'; throw new HttpError(401, data) }
  if (!response.ok) throw new HttpError(response.status, data)
  return data
}

function showToast(message, action) {
  toast.replaceChildren(el('span', {}, message), action ? el('button', { type: 'button', class: 'text-button light', onclick: action.run }, action.label) : null)
  toast.hidden = false
  clearTimeout(showToast.timer)
  if (!action) showToast.timer = setTimeout(() => { toast.hidden = true }, 4000)
}

// ---------- cover tiles ----------

const KINDS = {
  questions: { label: 'Questions', color: '#F07A62' },
  report: { label: 'Report', color: '#3DA5E8' },
  learning: { label: 'Learning', color: '#EE6A8A' },
  update: { label: 'Update', color: '#F5B83D' },
  digest: { label: 'Digest', color: '#2D6FD9' },
  note: { label: 'Note', color: '#1F9A8B' },
  options: { label: 'Options', color: '#8A6BE0' }
}
const kindLabel = (kind) => KINDS[kind]?.label ?? kind

function glyph(kind, big = false) {
  const s = big ? 1.4 : 1
  switch (kind) {
    case 'questions':
      return el('span', { class: 'g-circle', style: { width: `${46 * s}px`, height: `${46 * s}px`, fontSize: `${26 * s}px` } }, '?')
    case 'report':
      return el('span', { class: 'g-bars' }, [30, 52, 40].map((h, i) => el('span', { style: { height: `${h * s}px`, opacity: i === 2 ? '0.7' : '1' } })))
    case 'learning':
      return el('span', { class: 'g-square', style: { color: KINDS.learning.color } }, icon('check', { size: 24 * s, stroke: 2.6 }))
    case 'update':
      return el('span', { class: 'g-list' }, [100, 75, 55].map((w, i) => el('span', { style: { width: `${w}%`, background: i < 2 ? '#F5B83D' : '#E6E8EE' } })))
    case 'note':
      return el('span', { class: 'g-note' }, [100, 85, 92, 60].map((w) => el('span', { style: { width: `${w}%` } })))
    case 'options':
      return el('span', { class: 'g-options' }, el('span'), el('span'))
    default:
      return svg('svg', { width: 64 * s, height: 54 * s, viewBox: '0 0 64 54', 'aria-hidden': 'true' },
        svg('path', { d: 'M14 12L50 12M14 12L32 44M50 12L32 44', stroke: 'rgba(255,255,255,0.75)', 'stroke-width': 2, fill: 'none' }),
        ...[[14, 12], [50, 12], [32, 44]].map(([cx, cy]) => svg('circle', { cx, cy, r: 8, fill: '#fff' })))
  }
}

function cover(kind, { big = false } = {}) {
  return el('span', { class: `cover${big ? ' big' : ''}`, style: { background: KINDS[kind]?.color ?? '#2D6FD9' }, 'aria-hidden': 'true' }, glyph(kind, big))
}

function entryRow(entry) {
  return el('a', { class: 'row-card', href: `#/entry/${entry.id}` },
    cover(entry.kind),
    el('span', { class: 'row-body' },
      el('span', { class: 'meta' }, `${entry.author_name} · ${entry.project}`),
      el('span', { class: 'row-title' }, entry.title),
      el('span', { class: 'row-foot' }, el('span', {}, fmtTime(entry.updated_at), entry.revision > 1 ? ' · updated' : ''), el('strong', {}, kindLabel(entry.kind)))))
}

function featured(entry) {
  return el('a', { class: 'featured', href: `#/entry/${entry.id}` },
    el('span', { class: 'featured-cover', style: { background: KINDS[entry.kind]?.color ?? '#F07A62' } },
      glyph(entry.kind, true),
      el('span', { class: 'featured-strip' }, `${entry.author_name} · ${entry.questions} question${entry.questions === 1 ? '' : 's'}`)),
    el('span', { class: 'featured-body' },
      el('span', { class: 'row-title big' }, entry.title),
      el('span', { class: 'row-foot' }, el('span', {}, entry.due ? `Due ${entry.due}` : fmtTime(entry.updated_at)), el('strong', {}, entry.project))))
}

function list(entries, empty) {
  if (!entries.length) return el('p', { class: 'empty' }, empty)
  return el('div', { class: 'rows' }, entries.map(entryRow))
}

function header(title, { greeting, badge } = {}) {
  return el('header', { class: 'page-head' },
    el('div', {}, greeting ? el('span', { class: 'greeting' }, greeting) : null, el('h1', {}, title)),
    badge !== undefined ? el('span', { class: 'me' }, initials(session.name || 'Me'), badge ? el('span', { class: 'dot', 'aria-label': 'Something needs you' }) : null) : null)
}

function sectionHead(title, link) {
  return el('div', { class: 'section-head' }, el('h2', {}, title), link ? el('a', { href: link.href }, link.label) : null)
}

// ---------- views ----------

async function homeView() {
  const data = await api('/home')
  const [first, ...rest] = data.needs_you
  return [
    header('Your digest', { greeting: session.name ? `Hi ${session.name},` : 'Hi,', badge: data.needs_you.length > 0 }),
    el('div', { class: 'page' },
      first ? [sectionHead('Needs you', { href: '#/asks', label: rest.length ? `See all ${data.needs_you.length}` : 'See all' }), featured(first)] : null,
      sectionHead('Latest', { href: '#/discover', label: 'See more' }),
      list(data.latest, 'Nothing here yet. Entries from your agents appear here as soon as they publish.'))
  ]
}

const discoverState = { q: '', project: '', kind: '' }
async function discoverView() {
  const projects = (await api('/projects')).projects
  const results = el('div', { class: 'results' })
  const count = el('p', { class: 'muted small', role: 'status' })
  const load = async (offset = 0) => {
    const params = new URLSearchParams({ offset: String(offset) })
    if (discoverState.q) params.set('q', discoverState.q)
    if (discoverState.project) params.set('project', discoverState.project)
    if (discoverState.kind) params.set('kind', discoverState.kind)
    const data = await api(`/entries?${params}`)
    if (offset === 0) results.replaceChildren()
    results.append(...data.entries.map(entryRow))
    if (!results.children.length) results.append(el('p', { class: 'empty' }, 'No entries match.'))
    count.textContent = `${results.querySelectorAll('.row-card').length} entr${results.querySelectorAll('.row-card').length === 1 ? 'y' : 'ies'}`
    if (data.next_offset !== null) {
      const more = el('button', { type: 'button', class: 'secondary-button' }, 'Load more')
      more.addEventListener('click', () => { more.remove(); load(data.next_offset) })
      results.append(more)
    }
  }
  const chipRow = (items, key, label) => {
    const row = el('div', { class: 'chips', role: 'group', 'aria-label': label })
    const draw = () => row.replaceChildren(...items.map(([value, text]) => {
      const on = discoverState[key] === value
      return el('button', { type: 'button', class: `chip${on ? ' on' : ''}`, 'aria-pressed': String(on), onclick: () => { discoverState[key] = value; draw(); load() } }, text)
    }))
    draw()
    return row
  }
  const search = el('input', { type: 'search', id: 'search', class: 'search-input', placeholder: 'Search entries, notes, agents', value: discoverState.q })
  let timer
  search.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { discoverState.q = search.value.trim(); load() }, 250) })
  await load()
  return [
    header('Discover'),
    el('div', { class: 'page' },
      el('label', { class: 'search', for: 'search' }, el('span', { class: 'visually-hidden' }, 'Search'), search, icon('search')),
      chipRow([['', 'All'], ...projects.map((p) => [p.id, p.name])], 'project', 'Project'),
      chipRow([['', 'Any kind'], ...Object.entries(KINDS).map(([k, v]) => [k, v.label])], 'kind', 'Kind'),
      count, results)
  ]
}

async function savedView() {
  const data = await api('/saved')
  return [header('Saved'), el('div', { class: 'page' }, list(data.entries, 'Save an entry with the bookmark button to keep it here.'))]
}

async function asksView() {
  const data = await api('/asks')
  return [
    header('Asks'),
    el('div', { class: 'page' },
      sectionHead('Waiting for you'), list(data.needs_you, 'Nothing is waiting for an answer.'),
      sectionHead('Answered'), list(data.answered, 'Answers you send appear here.'))
  ]
}

function refUrl(ref) {
  if (ref.url) return ref.url
  const template = session.refUrls[ref.system]
  if (!template) return null
  if (ref.system === 'github') {
    const m = /^([\w.-]+\/[\w.-]+)#(\d+)$/.exec(ref.id)
    return m ? template.replace('{repo}', m[1]).replace('{number}', m[2]) : null
  }
  return template.replace('{id}', encodeURI(ref.id))
}

function entryHeader(label, actions) {
  return el('div', { class: 'top-bar' },
    el('a', { href: '#/', class: 'icon-button', 'aria-label': 'Back', onclick: (e) => { e.preventDefault(); if (history.length > 1) history.back(); else location.hash = '#/' } }, icon('back', { size: 24 })),
    el('span', { class: 'top-title' }, label), actions ?? el('span', { class: 'icon-spacer' }))
}

function articleBody(body, data, ctx) {
  const sources = body.sources?.length ? el('section', { class: 'sources' }, el('h2', {}, 'Sources'), el('ul', {}, body.sources.map((s) => el('li', {}, el('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer' }, s.label))))) : null
  const refs = body.refs?.length ? el('div', { class: 'refs' }, body.refs.map((r) => {
    const href = refUrl(r)
    const text = r.label ?? `${r.system} ${r.id}`
    return href ? el('a', { class: 'ref', href, target: '_blank', rel: 'noopener noreferrer' }, text, icon('external', { size: 14 })) : el('span', { class: 'ref' }, text)
  })) : null
  return el('article', { class: 'article' },
    el('div', { class: 'byline' },
      el('span', { class: 'avatar', style: { background: avatarColor(data.author) } }, initials(data.author_name)),
      el('span', { class: 'byline-text' }, el('strong', {}, data.author_name), el('span', { class: 'muted small' }, data.subline))),
    el('div', { class: 'title-row' }, el('h1', {}, body.title), data.titleActions),
    data.banner,
    el('p', { class: 'lead' }, body.summary),
    body.topics?.length ? el('ul', { class: 'topics', 'aria-label': 'Topics' }, body.topics.map((t) => el('li', {}, t))) : null,
    el('div', { class: 'blocks' }, renderBlocks(body.blocks, ctx)),
    refs, sources)
}

async function entryView(id, revision) {
  const data = await api(`/entries/${id}${revision ? `?revision=${revision}` : ''}`)
  const isCurrent = data.shown_revision === data.revision
  const ctx = {
    entryId: data.id, revision: data.shown_revision, responses: data.responses.filter((r) => r.revision === data.shown_revision),
    canSubmit: isCurrent && data.status === 'published',
    assetUrl, refUrl,
    submit: (blockId, payload) => api(`/entries/${data.id}/responses`, { method: 'POST', body: { block_id: blockId, revision: data.shown_revision, ...payload } })
  }
  let saved = data.saved
  const save = el('button', { type: 'button', class: `icon-button${saved ? ' active' : ''}`, 'aria-label': 'Save', 'aria-pressed': String(saved) }, icon('bookmark'))
  save.addEventListener('click', async () => {
    saved = !saved
    save.classList.toggle('active', saved)
    save.setAttribute('aria-pressed', String(saved))
    await api(`/saved/${data.id}`, { method: 'PUT', body: { saved } }).catch(() => {})
    showToast(saved ? 'Saved' : 'Removed from saved')
  })
  const share = el('button', { type: 'button', class: 'icon-button', 'aria-label': 'Share link' }, icon('share'))
  share.addEventListener('click', async () => {
    const url = location.href
    if (navigator.share) navigator.share({ title: data.title, url }).catch(() => {})
    else { await navigator.clipboard?.writeText(url).catch(() => {}); showToast('Link copied') }
  })
  const revisions = el('select', { class: 'input', 'aria-label': 'Revision' }, data.revisions.map((r) => el('option', { value: r.revision, selected: r.revision === data.shown_revision }, `Revision ${r.revision} · ${fmtTime(r.created_at)}`)))
  revisions.addEventListener('change', () => { location.hash = `#/entry/${data.id}${Number(revisions.value) === data.revision ? '' : `?rev=${revisions.value}`}` })
  const infoPanel = el('div', { class: 'info-panel card', hidden: true },
    el('p', { class: 'small' }, `${data.project_name} · ${data.project}/${data.key}`),
    el('p', { class: 'small' }, `First published ${new Date(data.created_at).toLocaleString()}`), revisions)
  const info = el('button', { type: 'button', class: 'icon-button', 'aria-label': 'Entry details and revisions', 'aria-expanded': 'false' }, icon('info'))
  info.addEventListener('click', () => { infoPanel.hidden = !infoPanel.hidden; info.setAttribute('aria-expanded', String(!infoPanel.hidden)) })
  let banner = null
  if (data.status === 'retired') banner = el('aside', { class: 'callout tone-warning' }, icon('warning'), el('div', {}, el('strong', {}, 'Retired'), el('p', {}, data.retired_reason ?? ''), data.superseded_by ? el('a', { href: `#/entry/${data.superseded_by}` }, 'Open the replacement') : null))
  else if (!isCurrent) banner = el('aside', { class: 'callout tone-info' }, icon('info'), el('div', {}, el('strong', {}, `You are reading revision ${data.shown_revision}`), el('a', { href: `#/entry/${data.id}` }, `Open the latest, revision ${data.revision}`)))
  view.entry = { id: data.id, revision: data.revision }
  return [
    entryHeader(kindLabel(data.kind), info),
    infoPanel,
    articleBody(data.body, {
      author: data.author, author_name: data.author_name,
      subline: `${data.project_name} · revision ${data.shown_revision} · ${fmtTime(data.revision_created_at)}`,
      titleActions: el('div', { class: 'title-actions' }, save, share), banner
    }, ctx)
  ]
}

async function previewView(id) {
  const data = await api(`/previews/${id}`)
  const ctx = { entryId: `preview-${id}`, revision: 0, responses: [], canSubmit: false, assetUrl, refUrl, submit: async () => { throw new Error('Previews do not take answers.') } }
  return [
    entryHeader(`Preview · ${kindLabel(data.body.kind)}`),
    articleBody(data.body, {
      author: data.author, author_name: data.author_name, subline: `${data.project_name} · preview until ${new Date(data.expires_at).toLocaleString()}`,
      banner: el('aside', { class: 'callout tone-info' }, icon('info'), el('div', {}, el('strong', {}, 'Preview'), el('p', {}, 'Only you can see this. It is not in your feed.')))
    }, ctx)
  ]
}

function loginView() {
  const input = el('input', { type: 'password', id: 'password', class: 'input', autocomplete: 'current-password', required: true })
  const status = el('p', { class: 'field-error', role: 'alert' })
  const form = el('form', { class: 'login card' },
    el('h1', {}, 'Digest Panel'), el('label', { for: 'password' }, 'Password'), input, status,
    el('button', { type: 'submit', class: 'primary-button' }, 'Sign in'))
  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    try {
      await api('/login', { method: 'POST', body: { password: input.value } })
      location.hash = '#/'
    } catch (error) {
      status.textContent = error.message
    }
  })
  return [el('div', { class: 'page login-page' }, form)]
}

// ---------- router ----------

const tabs = [
  ['#/', 'Home', 'M12 3l9 7.5V21h-6v-6H9v6H3V10.5z'],
  ['#/discover', 'Discover', null],
  ['#/saved', 'Saved', 'M6 2h12a1 1 0 0 1 1 1v19l-7-4.5L5 22V3a1 1 0 0 1 1-1z'],
  ['#/asks', 'Asks', 'M4 3h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H9l-5 4V4a1 1 0 0 1 1-1z']
]

function drawNav(active) {
  nav.replaceChildren(...tabs.map(([href, label, d]) => el('a', { href, class: `tab${active === href ? ' on' : ''}`, 'aria-label': label, ...(active === href ? { 'aria-current': 'page' } : {}) },
    d ? svg('svg', { width: 26, height: 26, viewBox: '0 0 24 24', fill: 'currentColor', 'aria-hidden': 'true' }, svg('path', { d }))
      : svg('svg', { width: 26, height: 26, viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svg('circle', { cx: 12, cy: 12, r: 10, fill: 'currentColor' }), svg('path', { d: 'M15.5 8.5l-2 5-5 2 2-5z', fill: '#fff' })),
    el('span', { class: 'tab-label' }, label))))
}

const view = { name: null, entry: null }
let rendering = 0

async function route() {
  const hash = location.hash || '#/'
  const [path, query] = hash.slice(1).split('?')
  const params = new URLSearchParams(query)
  const parts = path.split('/').filter(Boolean)
  const token = ++rendering
  let name = parts[0] ?? 'home'
  view.entry = null
  let content
  try {
    if (name === 'login') content = loginView()
    else if (name === 'discover') content = await discoverView()
    else if (name === 'saved') content = await savedView()
    else if (name === 'asks') content = await asksView()
    else if (name === 'entry' && parts[1]) content = await entryView(parts[1], params.get('rev'))
    else if (name === 'preview' && parts[1]) content = await previewView(parts[1])
    else { name = 'home'; content = await homeView() }
  } catch (error) {
    if (error.status === 401) return
    content = [entryHeader('Not found'), el('div', { class: 'page' }, el('p', { class: 'empty' }, error.message))]
  }
  if (token !== rendering) return
  view.name = name
  main.replaceChildren(...content.flat())
  const tabbed = ['home', 'discover', 'saved', 'asks'].includes(name)
  nav.hidden = !tabbed
  document.body.classList.toggle('reading', !tabbed)
  if (tabbed) drawNav(name === 'home' ? '#/' : `#/${name}`)
  document.title = name === 'entry' || name === 'preview' ? `${main.querySelector('h1')?.textContent ?? 'Entry'} · Digest Panel` : 'Digest Panel'
  if (!view.keepScroll) window.scrollTo(0, 0)
  view.keepScroll = false
}

// ---------- staying up to date ----------

async function checkForUpdates() {
  if (document.visibilityState !== 'visible' || view.name === 'login') return
  let version
  try { version = await api('/version') } catch { return }
  if (session.app && version.app !== session.app) {
    const registration = await navigator.serviceWorker?.getRegistration()
    if (registration) await registration.update().catch(() => {})
    else location.reload()
    return
  }
  if (session.feed !== null && version.feed !== session.feed) {
    if (['home', 'discover', 'saved', 'asks'].includes(view.name)) { view.keepScroll = true; route() }
    else if (view.name === 'entry' && view.entry) {
      const fresh = await api(`/entries/${view.entry.id}`).catch(() => null)
      if (fresh && fresh.revision !== view.entry.revision) showToast(`Revision ${fresh.revision} is available`, { label: 'Show', run: () => { toast.hidden = true; route() } })
    }
  }
  session.feed = version.feed
}

async function boot() {
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    const hadController = Boolean(navigator.serviceWorker.controller)
    navigator.serviceWorker.register(appUrl('sw.js')).catch(() => {})
    // A new release has taken over: reload once. Form drafts are kept on the device.
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) location.reload() })
  }
  try {
    const s = await api('/session')
    session.name = s.owner_name
    session.refUrls = s.ref_urls ?? {}
    session.app = s.app_version
    if (!s.signed_in) location.hash = '#/login'
  } catch { /* offline: the cached shell still opens */ }
  window.addEventListener('hashchange', route)
  document.addEventListener('visibilitychange', checkForUpdates)
  setInterval(checkForUpdates, 30000)
  await route()
  checkForUpdates()
}

boot()
