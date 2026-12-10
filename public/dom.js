// DOM helpers. Text is always set with text nodes, never parsed as HTML.
const SVG_NS = 'http://www.w3.org/2000/svg'

function apply(node, attrs) {
  for (const [key, value] of Object.entries(attrs ?? {})) {
    if (value === undefined || value === null || value === false) continue
    if (key === 'class') node.setAttribute('class', value)
    else if (key === 'style') Object.assign(node.style, value)
    else if (key.startsWith('on')) node.addEventListener(key.slice(2).toLowerCase(), value)
    else if (key === 'dataset') Object.assign(node.dataset, value)
    else node.setAttribute(key, value === true ? '' : String(value))
  }
}

function add(node, children) {
  for (const child of children.flat(Infinity)) {
    if (child === undefined || child === null || child === false) continue
    node.append(child instanceof Node ? child : document.createTextNode(String(child)))
  }
}

export function el(tag, attrs, ...children) {
  const node = document.createElement(tag)
  apply(node, attrs)
  add(node, children)
  return node
}

export function svg(tag, attrs, ...children) {
  const node = document.createElementNS(SVG_NS, tag)
  apply(node, attrs)
  add(node, children)
  return node
}

// Stroke icons, drawn from path data so no markup is parsed.
const ICONS = {
  back: ['M15 5l-7 7 7 7'],
  search: ['M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z', 'M21 21l-4-4'],
  bookmark: ['M6 3h12v18l-6-4-6 4z'],
  share: ['M21 3L3 10.5l7 2.5 2.5 7z', 'M10 13l11-10'],
  info: ['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z', 'M12 11v6', 'M12 7.5h.01'],
  check: ['M5 12l5 5L20 7'],
  warning: ['M12 3l10 18H2z', 'M12 10v4', 'M12 17h.01'],
  alert: ['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z', 'M12 7v6', 'M12 16.5h.01'],
  copy: ['M9 9h11v11H9z', 'M5 15H4V4h11v1'],
  list: ['M9 6h11', 'M9 12h11', 'M9 18h11', 'M4 6h.01', 'M4 12h.01', 'M4 18h.01'],
  external: ['M14 4h6v6', 'M20 4l-9 9', 'M18 14v6H4V6h6'],
  chevron: ['M9 6l6 6-6 6'],
  close: ['M6 6l12 12', 'M18 6L6 18']
}

export function icon(name, { size = 22, label, stroke = 1.8 } = {}) {
  return svg('svg', {
    width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': stroke,
    'stroke-linecap': 'round', 'stroke-linejoin': 'round', ...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': 'true' })
  }, (ICONS[name] ?? []).map((d) => svg('path', { d })))
}

export function fmtTime(iso) {
  const date = new Date(iso)
  const now = new Date()
  const day = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const diff = (day(now) - day(date)) / 86400000
  const time = date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
  if (diff === 0) return time
  if (diff === 1) return 'Yesterday'
  if (diff < 7) return date.toLocaleDateString(undefined, { weekday: 'long' })
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(date.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) })
}

export function initials(name) {
  return name.split(/[\s-]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?'
}

const AVATAR_COLORS = ['#2D6FD9', '#14307C', '#8A4FD8', '#1F7A6D', '#B4412B', '#7A5A00']
export function avatarColor(id) {
  let h = 0
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return AVATAR_COLORS[h % AVATAR_COLORS.length]
}
