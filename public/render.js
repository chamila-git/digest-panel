// Renders digest/v2 blocks to DOM. The app owns every visual decision here.
import { el, svg, icon, fmtTime } from './dom.js'
import { markdown, inline } from './markdown.js'

// Categorical chart palette, slots in fixed order (validated light-mode reference palette).
export const SERIES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647']
const numberFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 })
const fmt = (v, unit) => (typeof v === 'number' ? numberFormat.format(v) : v) + (unit ? ` ${unit}` : '')
let uid = 0
const nextId = (prefix) => `${prefix}-${++uid}`

export function renderBlocks(blocks, ctx) {
  return blocks.map((block) => renderBlock(block, ctx))
}

function renderBlock(block, ctx) {
  const fn = renderers[block.type]
  const node = fn ? fn(block, ctx) : el('p', { class: 'muted' }, `Unsupported block: ${block.type}`)
  node.classList.add('block', `block-${block.type}`)
  if (block.id) node.id = `block-${block.id}`
  return node
}

function section(title, ...children) {
  return el('section', {}, title ? el('h2', { class: 'block-title' }, title) : null, ...children)
}

function figure(label, ...children) {
  return el('figure', { class: 'figure' }, ...children, label ? el('figcaption', {}, label) : null)
}

const renderers = {
  markdown: (b) => markdown(b.text),

  takeaways: (b) => el('section', { class: 'takeaways', 'aria-label': 'Key takeaways' },
    el('h2', {}, 'Key takeaways'),
    el('ol', {}, b.items.map((item) => el('li', {}, inline(item))))),

  callout(b) {
    const name = { info: 'info', success: 'check', warning: 'warning', danger: 'alert' }[b.tone]
    return el('aside', { class: `callout tone-${b.tone}`, role: b.tone === 'danger' ? 'alert' : 'note' },
      icon(name),
      el('div', {}, b.title ? el('strong', {}, b.title) : null, el('p', {}, inline(b.text))))
  },

  code(b) {
    const button = el('button', { type: 'button', class: 'icon-button small', 'aria-label': 'Copy code' }, icon('copy', { size: 18 }))
    button.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(b.code); button.replaceChildren(icon('check', { size: 18 })) } catch { /* clipboard unavailable */ }
    })
    return el('figure', { class: 'figure code-figure' },
      el('div', { class: 'code-head' }, el('span', {}, b.language ?? 'code'), button),
      el('pre', { class: 'code' }, el('code', {}, b.code)),
      b.caption ? el('figcaption', {}, b.caption) : null)
  },

  details: (b, ctx) => el('details', { class: 'details' }, el('summary', {}, b.summary), el('div', { class: 'details-body' }, renderBlocks(b.blocks, ctx))),

  columns: (b, ctx) => el('div', { class: `columns cols-${b.columns.length}` }, b.columns.map((c) => el('div', {}, renderBlocks(c.blocks, ctx)))),

  tabs(b, ctx) {
    const id = nextId('tabs')
    const list = el('div', { class: 'tablist', role: 'tablist' })
    const panels = b.tabs.map((tab, i) => el('div', { class: 'tabpanel', role: 'tabpanel', id: `${id}-p${i}`, 'aria-labelledby': `${id}-t${i}`, hidden: i > 0 }, renderBlocks(tab.blocks, ctx)))
    const buttons = b.tabs.map((tab, i) => el('button', { type: 'button', role: 'tab', id: `${id}-t${i}`, 'aria-controls': `${id}-p${i}`, 'aria-selected': String(i === 0), tabindex: i === 0 ? '0' : '-1' }, tab.label))
    const select = (i) => buttons.forEach((btn, j) => {
      btn.setAttribute('aria-selected', String(i === j))
      btn.tabIndex = i === j ? 0 : -1
      panels[j].hidden = i !== j
      if (i === j) btn.focus()
    })
    buttons.forEach((btn, i) => {
      btn.addEventListener('click', () => select(i))
      btn.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight') select((i + 1) % buttons.length)
        if (e.key === 'ArrowLeft') select((i - 1 + buttons.length) % buttons.length)
      })
    })
    list.append(...buttons)
    return el('div', { class: 'tabs' }, list, panels)
  },

  stats: (b) => el('div', { class: `stats n-${b.items.length}` }, b.items.map((item) => el('div', { class: `stat tone-${item.tone}` },
    el('span', { class: 'stat-value' }, fmt(item.value), item.unit ? el('small', {}, ` ${item.unit}`) : null),
    el('span', { class: 'stat-label' }, item.label),
    item.delta ? el('span', { class: 'stat-delta' }, item.delta) : null,
    item.trend ? sparkline(item.trend, item.label) : null))),

  chart: (b) => chart(b),
  table: (b) => table(b),

  progress: (b) => el('div', { class: 'progress-list' }, b.items.map((item) => {
    const pct = Math.round((item.done / item.total) * 100)
    return el('div', { class: 'progress-item' },
      el('div', { class: 'progress-head' }, el('span', {}, item.label), el('span', { class: 'num' }, `${fmt(item.done)} of ${fmt(item.total)}`)),
      el('div', { class: 'bar-track', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(item.total), 'aria-valuenow': String(item.done), 'aria-label': item.label },
        el('span', { class: 'bar-fill', style: { width: `${pct}%` } })))
  })),

  flow: (b) => flow(b),
  sequence: (b) => sequence(b),

  layers: (b) => figure(null, el('div', { class: 'layers' }, b.layers.map((layer) => el('div', { class: 'layer' },
    el('span', { class: 'layer-label' }, layer.label),
    el('div', { class: 'layer-boxes' }, layer.boxes.map((box) => el('span', { class: `layer-box tone-${box.tone}${box.highlight ? ' highlight' : ''}` }, box.label, box.highlight ? el('span', { class: 'visually-hidden' }, ' (changed)') : null))))))),

  timeline: (b) => el('ol', { class: 'timeline' }, b.events.map((e) => el('li', { class: `status-${e.status}` },
    el('span', { class: 'timeline-dot', 'aria-hidden': 'true' }),
    el('div', {}, el('span', { class: 'timeline-date' }, e.date, el('span', { class: 'visually-hidden' }, ` (${e.status})`)),
      el('strong', {}, e.label), e.detail ? el('p', {}, e.detail) : null)))),

  mermaid: (b) => el('figure', { class: 'figure' },
    el('p', { class: 'muted small' }, 'Diagram source. This app draws flow, sequence, layers and timeline diagrams; Mermaid is shown as text.'),
    el('pre', { class: 'code' }, el('code', {}, b.source)),
    b.caption ? el('figcaption', {}, b.caption) : null),

  image: (b, ctx) => el('figure', { class: 'figure image' },
    el('img', { src: ctx.assetUrl(b.asset), alt: b.alt, loading: 'lazy' }),
    b.caption ? el('figcaption', {}, b.caption) : null),

  options: (b, ctx) => options(b, ctx),

  task(b, ctx) {
    const href = ctx.refUrl(b.ref)
    const labels = { todo: 'To do', 'in-progress': 'In progress', blocked: 'Blocked', done: 'Done', cancelled: 'Cancelled' }
    return el('div', { class: 'task-card' },
      el('span', { class: `task-icon status-${b.status}` }, icon(b.status === 'done' ? 'check' : 'list', { size: 20 })),
      el('div', { class: 'task-body' },
        el('strong', {}, b.title),
        el('span', { class: 'muted small' }, [`${b.ref.id} · ${labels[b.status]}`, b.owner && ` · ${b.owner}`, b.due && ` · due ${b.due}`].filter(Boolean).join('')),
        b.note ? el('span', { class: 'small' }, b.note) : null),
      href ? el('a', { href, target: '_blank', rel: 'noopener noreferrer', class: 'link-strong' }, 'Open') : null)
  },

  form: (b, ctx) => form(b, ctx),
  quiz: (b, ctx) => quiz(b, ctx)
}

function sparkline(values, label) {
  const w = 96, h = 28
  const min = Math.min(...values), max = Math.max(...values)
  const span = max - min || 1
  const points = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - 3 - ((v - min) / span) * (h - 6)}`).join(' ')
  return svg('svg', { class: 'sparkline', width: w, height: h, viewBox: `0 0 ${w} ${h}`, role: 'img', 'aria-label': `${label} trend: ${values.join(', ')}` },
    svg('polyline', { points, fill: 'none', stroke: SERIES[0], 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }))
}

// ---------- charts ----------

function niceMax(max) {
  if (max <= 0) return 1
  const exp = 10 ** Math.floor(Math.log10(max))
  const f = max / exp
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * exp
}

// Even tick steps (1, 2, 2.5 or 5 times a power of ten) that cover min to max in about four steps.
function niceTicks(min, max) {
  const raw = (max - min || 1) / 4
  const exp = 10 ** Math.floor(Math.log10(raw))
  const f = raw / exp
  const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * exp
  const lo = Math.floor(min / step) * step
  const hi = Math.ceil(max / step) * step
  const ticks = []
  for (let t = lo; t <= hi + step / 2; t += step) ticks.push(Math.round(t / step) * step)
  return ticks
}

function legend(series) {
  if (series.length < 2) return null
  return el('ul', { class: 'legend' }, series.map((s, i) => el('li', {}, el('span', { class: 'swatch', style: { background: SERIES[i] } }), s.name)))
}

function dataTable(b) {
  return el('div', { class: 'table-scroll' }, el('table', { class: 'data-table' },
    el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, ''), b.series.map((s) => el('th', { scope: 'col', class: 'num' }, s.name)))),
    el('tbody', {}, b.x.map((label, i) => el('tr', {}, el('th', { scope: 'row' }, label), b.series.map((s) => el('td', { class: 'num' }, fmt(s.values[i], b.unit))))))))
}

function chart(b) {
  const body = el('div', { class: 'chart-body' })
  const tableView = el('div', { class: 'chart-table', hidden: true }, dataTable(b))
  const toggle = el('button', { type: 'button', class: 'text-button', 'aria-expanded': 'false' }, 'Show data')
  toggle.addEventListener('click', () => {
    const show = tableView.hidden
    tableView.hidden = !show
    body.hidden = show
    toggle.textContent = show ? 'Show chart' : 'Show data'
    toggle.setAttribute('aria-expanded', String(show))
  })
  if (b.chart === 'bar' || b.chart === 'stacked-bar') body.append(barChart(b))
  else body.append(lineChart(b))
  return el('figure', { class: 'figure chart' },
    el('div', { class: 'chart-head' }, el('h2', { class: 'block-title' }, b.title), toggle),
    b.unit ? el('p', { class: 'muted small chart-unit' }, b.unit) : null,
    legend(b.series), body, tableView,
    b.note ? el('figcaption', {}, b.note) : null)
}

function barChart(b) {
  const stacked = b.chart === 'stacked-bar'
  const totals = b.x.map((_, i) => b.series.reduce((sum, s) => sum + s.values[i], 0))
  const max = niceMax(stacked ? Math.max(...totals) : Math.max(...b.series.flatMap((s) => s.values)))
  return el('div', { class: 'bars', role: 'img', 'aria-label': `${b.title}. ${b.x.map((x, i) => `${x}: ${b.series.map((s) => `${b.series.length > 1 ? s.name + ' ' : ''}${fmt(s.values[i], b.unit)}`).join(', ')}`).join('; ')}` },
    b.x.map((label, i) => el('div', { class: 'bar-group' },
      el('span', { class: 'bar-label' }, label),
      stacked
        ? el('div', { class: 'bar-row' },
          el('div', { class: 'bar-stack', style: { width: `${(totals[i] / max) * 100}%` } },
            b.series.map((s, j) => s.values[i] > 0 ? el('span', { class: 'bar-seg tip', 'data-tip': `${s.name}: ${fmt(s.values[i], b.unit)}`, style: { flexGrow: String(s.values[i]), background: SERIES[j] } }) : null)),
          el('span', { class: 'bar-value' }, fmt(totals[i])))
        : b.series.map((s, j) => el('div', { class: 'bar-row' },
          el('span', { class: 'bar tip', 'data-tip': `${b.series.length > 1 ? s.name + ': ' : ''}${fmt(s.values[i], b.unit)}`, style: { width: `${(s.values[i] / max) * 100}%`, background: SERIES[j] } }),
          el('span', { class: 'bar-value' }, fmt(s.values[i])))))))
}

function lineChart(b) {
  const W = 340, H = 200, L = 40, R = 12, T = 12, B = 28
  const all = b.series.flatMap((s) => s.values)
  const ticks = niceTicks(Math.min(0, ...all), Math.max(...all))
  const min = ticks[0]
  const max = ticks[ticks.length - 1]
  const x = (i) => L + (b.x.length === 1 ? (W - L - R) / 2 : (i / (b.x.length - 1)) * (W - L - R))
  const y = (v) => T + (1 - (v - min) / (max - min)) * (H - T - B)
  const step = Math.max(1, Math.ceil(b.x.length / 5))
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'line-chart', role: 'img', 'aria-label': `${b.title}. ${b.series.map((s) => `${s.name}: ${s.values.map((v, i) => `${b.x[i]} ${fmt(v, b.unit)}`).join(', ')}`).join('. ')}` })
  for (const t of ticks) {
    root.append(svg('line', { x1: L, x2: W - R, y1: y(t), y2: y(t), class: t === 0 ? 'axis' : 'grid' }))
    root.append(svg('text', { x: L - 6, y: y(t) + 4, 'text-anchor': 'end', class: 'tick' }, fmt(Number(t.toPrecision(6)))))
  }
  b.x.forEach((label, i) => {
    if (i % step === 0 || i === b.x.length - 1) root.append(svg('text', { x: x(i), y: H - 8, 'text-anchor': i === 0 ? 'start' : i === b.x.length - 1 ? 'end' : 'middle', class: 'tick' }, label))
  })
  b.series.forEach((s, j) => {
    const points = s.values.map((v, i) => `${x(i)},${y(v)}`).join(' ')
    if (b.chart === 'area') root.append(svg('polygon', { points: `${x(0)},${y(Math.max(min, 0))} ${points} ${x(s.values.length - 1)},${y(Math.max(min, 0))}`, fill: SERIES[j], 'fill-opacity': b.series.length > 1 ? 0.12 : 0.18 }))
    root.append(svg('polyline', { points, fill: 'none', stroke: SERIES[j], 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }))
    if (s.values.length <= 12) s.values.forEach((v, i) => root.append(svg('circle', { cx: x(i), cy: y(v), r: 4, fill: SERIES[j], stroke: '#fff', 'stroke-width': 2 })))
  })
  // Crosshair and tooltip.
  const cross = svg('line', { y1: T, y2: H - B, class: 'crosshair', visibility: 'hidden' })
  root.append(cross)
  const wrap = el('div', { class: 'line-wrap' }, root)
  const tip = el('div', { class: 'chart-tip', hidden: true })
  wrap.append(tip)
  const overlay = svg('rect', { x: L, y: T, width: W - L - R, height: H - T - B, fill: 'transparent' })
  root.append(overlay)
  const show = (event) => {
    const box = root.getBoundingClientRect()
    const px = ((event.clientX - box.left) / box.width) * W
    const i = Math.max(0, Math.min(b.x.length - 1, Math.round(((px - L) / (W - L - R)) * (b.x.length - 1))))
    cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); cross.setAttribute('visibility', 'visible')
    tip.replaceChildren(el('strong', {}, b.x[i]), ...b.series.map((s, j) => el('span', {}, el('span', { class: 'swatch', style: { background: SERIES[j] } }), `${b.series.length > 1 ? s.name + ': ' : ''}${fmt(s.values[i], b.unit)}`)))
    tip.hidden = false
    const left = (x(i) / W) * box.width
    tip.style.left = `${Math.min(Math.max(left, 60), box.width - 60)}px`
  }
  overlay.addEventListener('pointermove', show)
  overlay.addEventListener('pointerdown', show)
  overlay.addEventListener('pointerleave', () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden') })
  return wrap
}

// ---------- table ----------

function cellText(value, format) {
  if (value === null || value === undefined) return '—'
  if (typeof value !== 'number') return String(value)
  if (format === 'percent') return `${numberFormat.format(value)}%`
  if (format === 'currency') return new Intl.NumberFormat(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)
  return numberFormat.format(value)
}

function table(b) {
  let sortKey = null
  let dir = 1
  const tbody = el('tbody')
  const headers = b.columns.map((col) => {
    const button = el('button', { type: 'button', class: 'sort' }, col.label)
    const th = el('th', { scope: 'col', class: col.align === 'right' ? 'num' : '', 'aria-sort': 'none' }, button)
    button.addEventListener('click', () => {
      dir = sortKey === col.key ? -dir : 1
      sortKey = col.key
      headers.forEach((h) => h.setAttribute('aria-sort', 'none'))
      th.setAttribute('aria-sort', dir === 1 ? 'ascending' : 'descending')
      draw()
    })
    return th
  })
  const draw = () => {
    const rows = [...b.rows]
    if (sortKey) rows.sort((a, c) => {
      const x = a[sortKey], y = c[sortKey]
      if (x === y) return 0
      if (x === null || x === undefined) return 1
      if (y === null || y === undefined) return -1
      return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))) * dir
    })
    tbody.replaceChildren(...rows.map((row) => el('tr', {}, b.columns.map((col) => el('td', { class: col.align === 'right' ? 'num' : '' }, cellText(row[col.key], col.format))))))
  }
  draw()
  return el('figure', { class: 'figure' },
    el('div', { class: 'table-scroll' }, el('table', { class: 'data-table' }, b.caption ? el('caption', {}, b.caption) : null, el('thead', {}, el('tr', {}, headers)), tbody)))
}

// ---------- diagrams ----------

function ranks(nodes, edges) {
  const out = new Map(nodes.map((n) => [n.id, []]))
  edges.forEach((e) => out.get(e.from)?.push(e.to))
  const state = new Map()
  const back = new Set()
  const visit = (id) => {
    state.set(id, 1)
    for (const to of out.get(id) ?? []) {
      if (state.get(to) === 1) back.add(`${id}>${to}`)
      else if (!state.has(to)) visit(to)
    }
    state.set(id, 2)
  }
  nodes.forEach((n) => { if (!state.has(n.id)) visit(n.id) })
  const rank = new Map(nodes.map((n) => [n.id, 0]))
  for (let pass = 0; pass < nodes.length; pass++) {
    let changed = false
    for (const e of edges) {
      if (back.has(`${e.from}>${e.to}`) || e.from === e.to) continue
      if (rank.get(e.to) < rank.get(e.from) + 1) { rank.set(e.to, rank.get(e.from) + 1); changed = true }
    }
    if (!changed) break
  }
  return rank
}

function flow(b) {
  const rank = ranks(b.nodes, b.edges)
  const levels = []
  b.nodes.forEach((n) => { (levels[rank.get(n.id)] ??= []).push(n) })
  const groups = new Map(b.groups.map((g) => [g.id, g.label]))
  const nodeEls = new Map()
  const canvas = el('div', { class: `flow dir-${b.direction}` })
  levels.forEach((level) => {
    canvas.append(el('div', { class: 'flow-level' }, level.map((n) => {
      const node = el('div', { class: `flow-node shape-${n.shape} tone-${n.tone}` },
        n.group ? el('span', { class: 'flow-group' }, groups.get(n.group)) : null,
        n.shape === 'database' || n.shape === 'person' ? el('span', { class: 'flow-shape-icon', 'aria-hidden': 'true' }, shapeIcon(n.shape)) : null,
        el('span', { class: 'flow-label' }, n.label),
        n.detail ? el('span', { class: 'flow-detail' }, n.detail) : null)
      nodeEls.set(n.id, node)
      return node
    })))
  })
  const marker = nextId('arrow')
  const layer = svg('svg', { class: 'flow-edges', 'aria-hidden': 'true' })
  canvas.prepend(layer)
  const labels = el('div', { class: 'flow-labels', 'aria-hidden': 'true' })
  canvas.append(labels)
  const draw = () => {
    const box = canvas.getBoundingClientRect()
    if (!box.width) return
    layer.setAttribute('width', canvas.scrollWidth)
    layer.setAttribute('height', canvas.scrollHeight)
    layer.replaceChildren(svg('defs', {}, svg('marker', { id: marker, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, svg('path', { d: 'M0 0L10 5L0 10z', class: 'arrow-head' }))))
    labels.replaceChildren()
    const rect = (id) => {
      const r = nodeEls.get(id).getBoundingClientRect()
      return { l: r.left - box.left + canvas.scrollLeft, t: r.top - box.top, r: r.right - box.left + canvas.scrollLeft, b: r.bottom - box.top, cx: (r.left + r.right) / 2 - box.left + canvas.scrollLeft, cy: (r.top + r.bottom) / 2 - box.top }
    }
    for (const e of b.edges) {
      const a = rect(e.from), c = rect(e.to)
      const forward = rank.get(e.to) > rank.get(e.from)
      let d, mx, my
      if (b.direction === 'TD') {
        if (forward) {
          const sy = a.b, ey = c.t - 2, k = (ey - sy) / 2
          d = `M${a.cx} ${sy} C${a.cx} ${sy + k} ${c.cx} ${ey - k} ${c.cx} ${ey}`
          mx = (a.cx + c.cx) / 2; my = (sy + ey) / 2
        } else {
          const side = Math.max(a.r, c.r) + 28
          d = `M${a.r} ${a.cy} C${side} ${a.cy} ${side} ${c.cy} ${c.r + 2} ${c.cy}`
          mx = side - 6; my = (a.cy + c.cy) / 2
        }
      } else if (forward) {
        const sx = a.r, ex = c.l - 2, k = (ex - sx) / 2
        d = `M${sx} ${a.cy} C${sx + k} ${a.cy} ${ex - k} ${c.cy} ${ex} ${c.cy}`
        mx = (sx + ex) / 2; my = (a.cy + c.cy) / 2
      } else {
        const below = Math.max(a.b, c.b) + 28
        d = `M${a.cx} ${a.b} C${a.cx} ${below} ${c.cx} ${below} ${c.cx} ${c.b + 2}`
        mx = (a.cx + c.cx) / 2; my = below - 6
      }
      layer.append(svg('path', { d, class: `edge ${e.style}`, 'marker-end': `url(#${marker})` }))
      if (e.label) labels.append(el('span', { class: 'edge-label', style: { left: `${mx}px`, top: `${my}px` } }, e.label))
    }
  }
  new ResizeObserver(draw).observe(canvas)
  const description = b.edges.map((e) => `${b.nodes.find((n) => n.id === e.from).label} to ${b.nodes.find((n) => n.id === e.to).label}${e.label ? ` (${e.label})` : ''}`).join('; ')
  return figure(null, el('div', { class: 'flow-wrap', role: 'img', 'aria-label': `Diagram: ${description || b.nodes.map((n) => n.label).join(', ')}` }, canvas))
}

function shapeIcon(shape) {
  const paths = shape === 'database'
    ? ['M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3z', 'M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6', 'M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3']
    : ['M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M4 21c0-4 3.6-6 8-6s8 2 8 6']
  return svg('svg', { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round' }, paths.map((d) => svg('path', { d })))
}

function sequence(b) {
  const index = new Map(b.actors.map((a, i) => [a.id, i]))
  const n = b.actors.length
  const grid = el('div', { class: 'sequence', style: { gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` } })
  b.actors.forEach((a) => grid.append(el('span', { class: 'seq-actor' }, a.label)))
  const steps = el('ol', { class: 'seq-steps', style: { gridColumn: `1 / span ${n}` } })
  b.steps.forEach((s) => {
    const from = index.get(s.from), to = index.get(s.to)
    const lo = Math.min(from, to), hi = Math.max(from, to)
    const row = el('li', { class: 'seq-row', style: { gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` } })
    const fromLabel = b.actors[from].label, toLabel = b.actors[to].label
    if (s.kind === 'note' || from === to) {
      row.append(el('span', { class: 'seq-note', style: { gridColumn: `${lo + 1} / ${hi + 2}` } }, s.text))
    } else {
      row.append(el('span', { class: `seq-msg ${s.kind} ${to > from ? 'right' : 'left'}`, style: { gridColumn: `${lo + 1} / ${hi + 2}` } },
        el('span', { class: 'seq-text' }, s.text), el('span', { class: 'seq-arrow', 'aria-hidden': 'true' }),
        el('span', { class: 'visually-hidden' }, ` (${fromLabel} to ${toLabel})`)))
    }
    steps.append(row)
  })
  grid.append(steps)
  return figure(null, grid)
}

// ---------- interactive ----------

function latestResponse(ctx, blockId) {
  return (ctx.responses ?? []).filter((r) => r.block_id === blockId).sort((a, b) => b.submitted_at.localeCompare(a.submitted_at))[0]
}

function ackNote(response) {
  if (!response?.acknowledged) return el('p', { class: 'muted small' }, `Sent ${fmtTime(response.submitted_at)}. Waiting for the agent to pick it up.`)
  return el('div', { class: 'ack' }, icon('check', { size: 18 }), el('div', {}, el('strong', {}, 'Picked up'), response.acknowledged.note ? el('p', {}, response.acknowledged.note) : null))
}

function draftStore(ctx, blockId) {
  const key = `digest-draft:${ctx.entryId}:${ctx.revision}:${blockId}`
  return {
    load: () => { try { return JSON.parse(localStorage.getItem(key)) ?? null } catch { return null } },
    save: (value) => { try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* storage full or blocked */ } },
    clear: () => { try { localStorage.removeItem(key) } catch { /* ignore */ } }
  }
}

function choiceButtons(q, getValue, setValue, { multi = false, disabled = false, results } = {}) {
  return el('div', { class: 'choices', role: multi ? 'group' : 'radiogroup', 'aria-label': q.text }, q.options.map((o) => {
    const button = el('button', { type: 'button', class: 'choice', role: multi ? 'checkbox' : 'radio', disabled },
      el('span', { class: 'choice-text' },
        el('span', { class: 'choice-label' }, o.label, q.recommended === o.value ? el('span', { class: 'badge' }, 'Recommended') : null),
        o.hint ? el('span', { class: 'choice-hint' }, o.hint) : null),
      el('span', { class: 'choice-mark', 'aria-hidden': 'true' }, icon('check', { size: 14, stroke: 3 })))
    const sync = () => {
      const v = getValue()
      const on = multi ? (v ?? []).includes(o.value) : v === o.value
      button.setAttribute('aria-checked', String(on))
      button.classList.toggle('on', on)
      if (results) {
        const correct = results.answer === o.value || (Array.isArray(results.answer) && results.answer.includes(o.value))
        button.classList.toggle('correct', correct)
        button.classList.toggle('wrong', on && !correct)
      }
    }
    button.addEventListener('click', () => {
      if (multi) {
        const v = new Set(getValue() ?? [])
        v.has(o.value) ? v.delete(o.value) : v.add(o.value)
        setValue([...v])
      } else setValue(o.value)
    })
    button.sync = sync
    sync()
    return button
  }))
}

function questionInput(q, state, onChange, idBase) {
  const value = () => state.answers[q.id]
  const set = (v) => { state.answers[q.id] = v; onChange() }
  const inputId = `${idBase}-${q.id}`
  switch (q.type) {
    case 'single': case 'multi': {
      const wrap = choiceButtons(q, value, set, { multi: q.type === 'multi' })
      if (q.allow_other) {
        const known = new Set(q.options.map((o) => o.value))
        const current = q.type === 'single' && value() && !known.has(value()) ? value() : ''
        const other = el('input', { type: 'text', id: `${inputId}-other`, class: 'input', placeholder: 'Something else', value: current })
        other.addEventListener('input', () => { if (q.type === 'single') set(other.value || undefined) })
        wrap.append(el('label', { class: 'other', for: `${inputId}-other` }, el('span', { class: 'visually-hidden' }, 'Other answer'), other))
      }
      return wrap
    }
    case 'text': case 'date': {
      const input = el('input', { type: q.type === 'date' ? 'date' : 'text', id: inputId, class: 'input', value: value() ?? '', 'aria-label': q.text })
      input.addEventListener('input', () => set(input.value || undefined))
      return input
    }
    case 'long-text': {
      const input = el('textarea', { id: inputId, class: 'input', rows: 4, 'aria-label': q.text })
      input.value = value() ?? ''
      input.addEventListener('input', () => set(input.value || undefined))
      return input
    }
    case 'yes-no':
      return choiceButtons({ ...q, options: [{ value: true, label: 'Yes' }, { value: false, label: 'No' }] }, value, set)
    case 'scale': {
      const points = []
      for (let i = q.scale.min; i <= q.scale.max; i++) points.push({ value: i, label: String(i) })
      return el('div', { class: 'scale' },
        choiceButtons({ ...q, options: points }, value, set),
        q.scale.min_label || q.scale.max_label ? el('div', { class: 'scale-labels' }, el('span', {}, q.scale.min_label ?? ''), el('span', {}, q.scale.max_label ?? '')) : null)
    }
  }
  return el('span')
}

function form(b, ctx) {
  const drafts = draftStore(ctx, b.id)
  const state = drafts.load() ?? { answers: {}, comments: {}, thoughts: '' }
  const latest = latestResponse(ctx, b.id)
  const root = el('section', { class: 'form-block', 'aria-labelledby': `${b.id}-title` })
  const status = el('div', { class: 'form-status', role: 'status' })
  const visible = (q) => !q.show_if || state.answers[q.show_if.question] === q.show_if.equals
  const progressFill = el('span', { class: 'bar-fill' })
  const progressText = el('span', { class: 'small' })
  const submit = el('button', { type: 'button', class: 'primary-button' })
  const questionEls = []
  const errors = new Map()

  const refresh = () => {
    const shown = b.questions.filter(visible)
    const answered = shown.filter((q) => state.answers[q.id] !== undefined && state.answers[q.id] !== '' && !(Array.isArray(state.answers[q.id]) && !state.answers[q.id].length)).length
    progressFill.style.width = `${shown.length ? (answered / shown.length) * 100 : 0}%`
    progressText.textContent = `${answered} of ${shown.length} answered`
    questionEls.forEach(({ q, node }) => { node.hidden = !visible(q); node.querySelectorAll('.choice').forEach((c) => c.sync?.()) })
    const missing = shown.filter((q) => q.required && (state.answers[q.id] === undefined || (Array.isArray(state.answers[q.id]) && !state.answers[q.id].length)))
    submit.disabled = !ctx.canSubmit || missing.length > 0
    submit.textContent = !ctx.canSubmit ? 'Preview only' : missing.length ? `Answer ${missing.length} more to submit` : latest ? 'Send updated answers' : 'Submit answers'
  }
  const changed = () => { drafts.save(state); refresh() }

  const thoughts = el('textarea', { id: `${b.id}-thoughts`, class: 'input', rows: 2, placeholder: 'Anything the questions miss' })
  thoughts.value = state.thoughts ?? ''
  thoughts.addEventListener('input', () => { state.thoughts = thoughts.value; drafts.save(state) })

  root.append(
    el('header', { class: 'form-head' },
      el('h2', { id: `${b.id}-title` }, b.title),
      b.intro ? el('p', {}, b.intro) : null,
      b.due ? el('span', { class: 'badge warm' }, `Due ${b.due}`) : null,
      el('div', { class: 'form-progress' }, el('span', { class: 'bar-track' }, progressFill), progressText),
      el('p', { class: 'muted small' }, 'Saved on this device as you type. Nothing is sent until you submit.')),
    ...(latest ? [el('div', { class: 'previous' }, ackNote(latest))] : []))

  b.questions.forEach((q, i) => {
    const comment = el('textarea', { id: `${b.id}-${q.id}-comment`, class: 'input comment', rows: 1, placeholder: 'Optional' })
    comment.value = state.comments[q.id] ?? ''
    comment.addEventListener('input', () => { state.comments[q.id] = comment.value || undefined; drafts.save(state) })
    const error = el('p', { class: 'field-error', hidden: true })
    errors.set(q.id, error)
    const node = el('fieldset', { class: 'card question' },
      el('legend', {}, el('span', { class: 'muted small' }, `Question ${i + 1}${q.required ? ' · required' : ''}`), el('span', { class: 'q-text' }, q.text)),
      questionInput(q, state, changed, b.id),
      error,
      el('label', { class: 'comment-label', for: `${b.id}-${q.id}-comment` }, 'Comment', comment))
    questionEls.push({ q, node })
    root.append(node)
  })

  submit.addEventListener('click', async () => {
    submit.disabled = true
    status.textContent = 'Sending…'
    errors.forEach((e) => { e.hidden = true })
    const answers = Object.fromEntries(Object.entries(state.answers).filter(([id, v]) => v !== undefined && visible(b.questions.find((q) => q.id === id))))
    const comments = Object.fromEntries(Object.entries(state.comments).filter(([, v]) => v))
    try {
      const response = await ctx.submit(b.id, { answers, comments, thoughts: state.thoughts || undefined })
      drafts.clear()
      ctx.responses = [response, ...(ctx.responses ?? [])]
      status.replaceChildren(el('div', { class: 'sent' }, icon('check', { size: 20 }), el('div', {}, el('strong', {}, 'Sent'), el('p', {}, 'The agent sees your answers the next time it checks.'))))
    } catch (error) {
      status.textContent = error.message
      for (const d of error.details ?? []) {
        const id = d.path.split('.')[1]
        const target = errors.get(id)
        if (target) { target.textContent = d.message; target.hidden = false }
      }
      refresh()
    }
  })
  root.append(el('div', { class: 'card' }, el('label', { for: `${b.id}-thoughts`, class: 'q-text' }, 'Anything else?'), thoughts), submit, status)
  refresh()
  return root
}

function quiz(b, ctx) {
  const latest = latestResponse(ctx, b.id)
  const state = { answers: latest ? { ...latest.answers.answers } : {} }
  const root = el('section', { class: 'form-block quiz', 'aria-labelledby': `${b.id}-title` })
  const status = el('div', { class: 'form-status', role: 'status' })
  const submit = el('button', { type: 'button', class: 'primary-button' })
  let results = latest?.score?.results ?? null
  const cards = el('div', { class: 'quiz-questions' })
  const draw = () => {
    cards.replaceChildren(...b.questions.map((q, i) => {
      const result = results ? results[q.id] : undefined
      return el('fieldset', { class: `card question${result === true ? ' right' : result === false ? ' missed' : ''}` },
        el('legend', {}, el('span', { class: 'muted small' }, `Question ${i + 1}`), el('span', { class: 'q-text' }, q.text)),
        choiceButtons(q, () => state.answers[q.id], (v) => { state.answers[q.id] = v; draw() }, { multi: q.type === 'multi', disabled: Boolean(results), results: results ? { answer: q.answer } : null }),
        results ? el('p', { class: 'explanation' }, el('strong', {}, result ? 'Right. ' : 'Not quite. '), q.explanation) : null)
    }))
    const done = b.questions.every((q) => state.answers[q.id] !== undefined && !(Array.isArray(state.answers[q.id]) && !state.answers[q.id].length))
    submit.hidden = Boolean(results)
    submit.disabled = !ctx.canSubmit || !done
    submit.textContent = ctx.canSubmit ? (done ? 'Check answers' : 'Answer every question') : 'Preview only'
  }
  const retry = el('button', { type: 'button', class: 'text-button' }, 'Try again')
  retry.addEventListener('click', () => { results = null; state.answers = {}; status.replaceChildren(); retry.hidden = true; draw() })
  retry.hidden = !results
  submit.addEventListener('click', async () => {
    submit.disabled = true
    try {
      const response = await ctx.submit(b.id, { answers: state.answers })
      results = response.score.results
      status.replaceChildren(el('p', { class: 'score' }, `${response.score.correct} of ${response.score.total} right`))
      retry.hidden = false
      draw()
    } catch (error) {
      status.textContent = error.message
      draw()
    }
  })
  if (latest?.score) status.append(el('p', { class: 'score' }, `${latest.score.correct} of ${latest.score.total} right`))
  root.append(el('header', { class: 'form-head' }, el('h2', { id: `${b.id}-title` }, b.title)), cards, submit, status, retry)
  draw()
  return root
}

function options(b, ctx) {
  const latest = b.ask ? latestResponse(ctx, b.id) : null
  let choice = latest?.answers.choice ?? null
  const cards = b.options.map((o) => {
    const card = el(b.ask ? 'button' : 'div', { class: 'option-card', ...(b.ask ? { type: 'button', role: 'radio', 'aria-checked': 'false' } : {}) },
      o.image ? el('img', { src: ctx.assetUrl(o.image), alt: '', class: 'option-image' }) : null,
      el('span', { class: 'option-title' }, o.title, o.recommended ? el('span', { class: 'badge' }, 'Recommended') : null),
      el('span', { class: 'option-summary' }, o.summary),
      o.pros.length ? el('ul', { class: 'pros' }, o.pros.map((p) => el('li', {}, el('span', { class: 'visually-hidden' }, 'Pro: '), p))) : null,
      o.cons.length ? el('ul', { class: 'cons' }, o.cons.map((c) => el('li', {}, el('span', { class: 'visually-hidden' }, 'Con: '), c))) : null)
    card.optionId = o.id
    return card
  })
  const root = el('section', { class: 'options-block' }, el('div', { class: 'options-grid', ...(b.ask ? { role: 'radiogroup', 'aria-label': 'Choose an option' } : {}) }, cards))
  if (!b.ask) return root
  const comment = el('textarea', { class: 'input', rows: 2, id: `${b.id}-comment`, placeholder: 'Why this one? (optional)' })
  const submit = el('button', { type: 'button', class: 'primary-button' })
  const status = el('div', { class: 'form-status', role: 'status' }, latest ? ackNote(latest) : null)
  const sync = () => {
    cards.forEach((c) => { const on = c.optionId === choice; c.classList.toggle('on', on); c.setAttribute('aria-checked', String(on)) })
    submit.disabled = !ctx.canSubmit || !choice
    submit.textContent = !ctx.canSubmit ? 'Preview only' : choice ? (latest ? 'Send updated choice' : 'Send my choice') : 'Choose an option'
  }
  cards.forEach((c) => c.addEventListener('click', () => { choice = c.optionId; sync() }))
  submit.addEventListener('click', async () => {
    submit.disabled = true
    try {
      await ctx.submit(b.id, { choice, comment: comment.value || undefined })
      status.replaceChildren(el('div', { class: 'sent' }, icon('check', { size: 20 }), el('div', {}, el('strong', {}, 'Sent'))))
    } catch (error) {
      status.textContent = error.message
    }
    sync()
  })
  root.append(el('label', { class: 'comment-label', for: `${b.id}-comment` }, 'Comment', comment), submit, status)
  sync()
  return root
}
