// A small Markdown subset rendered straight to DOM nodes. Raw HTML stays text.
import { el } from './dom.js'

const safeUrl = (href) => {
  try {
    const url = new URL(href)
    return ['http:', 'https:', 'mailto:'].includes(url.protocol) ? url.href : null
  } catch {
    return null
  }
}

const INLINE = /(\*\*[^*]+\*\*|__[^_]+__|\*[^*\s][^*]*\*|_[^_\s][^_]*_|`[^`]+`|\[[^\]]+\]\([^)\s]+\))/

export function inline(text) {
  const out = []
  let rest = text
  while (rest) {
    const match = INLINE.exec(rest)
    if (!match) { out.push(rest); break }
    if (match.index) out.push(rest.slice(0, match.index))
    const token = match[0]
    if (token.startsWith('**') || token.startsWith('__')) out.push(el('strong', {}, inline(token.slice(2, -2))))
    else if (token.startsWith('`')) out.push(el('code', {}, token.slice(1, -1)))
    else if (token.startsWith('[')) {
      const [, label, href] = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(token)
      const url = safeUrl(href)
      out.push(url ? el('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, inline(label)) : label)
    } else out.push(el('em', {}, inline(token.slice(1, -1))))
    rest = rest.slice(match.index + token.length)
  }
  return out
}

const isTableRow = (line) => /^\s*\|.*\|\s*$/.test(line)
const cells = (line) => line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim())

export function markdown(text) {
  const root = el('div', { class: 'md' })
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) { i++; continue }
    let m
    if ((m = /^```\s*([\w-]*)\s*$/.exec(line))) {
      const body = []
      i++
      while (i < lines.length && !/^```\s*$/.test(lines[i])) body.push(lines[i++])
      i++
      root.append(el('pre', { class: 'code' }, el('code', {}, body.join('\n'))))
    } else if ((m = /^(#{1,4})\s+(.*)$/.exec(line))) {
      const level = Math.min(Math.max(m[1].length, 2), 4) + 1
      root.append(el(`h${level}`, {}, inline(m[2])))
      i++
    } else if (/^\s*[-*]\s+/.test(line) || /^\s*\d+[.)]\s+/.test(line)) {
      const ordered = /^\s*\d+[.)]\s+/.test(line)
      const list = el(ordered ? 'ol' : 'ul')
      while (i < lines.length && (ordered ? /^\s*\d+[.)]\s+/ : /^\s*[-*]\s+/).test(lines[i])) {
        list.append(el('li', {}, inline(lines[i].replace(ordered ? /^\s*\d+[.)]\s+/ : /^\s*[-*]\s+/, ''))))
        i++
      }
      root.append(list)
    } else if (/^\s*>/.test(line)) {
      const quote = []
      while (i < lines.length && /^\s*>/.test(lines[i])) quote.push(lines[i++].replace(/^\s*>\s?/, ''))
      root.append(el('blockquote', {}, el('p', {}, inline(quote.join(' ')))))
    } else if (isTableRow(line) && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
      const head = cells(line)
      i += 2
      const rows = []
      while (i < lines.length && isTableRow(lines[i])) rows.push(cells(lines[i++]))
      root.append(el('div', { class: 'table-scroll' }, el('table', {},
        el('thead', {}, el('tr', {}, head.map((h) => el('th', { scope: 'col' }, inline(h))))),
        el('tbody', {}, rows.map((r) => el('tr', {}, head.map((_, j) => el('td', {}, inline(r[j] ?? ''))))))
      )))
    } else {
      const para = []
      while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|```|\s*[-*]\s|\s*\d+[.)]\s|\s*>)/.test(lines[i]) && !isTableRow(lines[i])) para.push(lines[i++].trim())
      if (!para.length) para.push(lines[i++].trim())
      root.append(el('p', {}, inline(para.join(' '))))
    }
  }
  return root
}
