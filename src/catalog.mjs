// Entry format digest/v2: the component catalog and the validator.
// The validator returns a normalized copy with defaults applied, plus errors
// and warnings that carry a JSON path, so an agent can fix its entry.

export const FORMAT = 'digest/v2'
export const KINDS = ['report', 'digest', 'note', 'learning', 'update', 'options', 'questions']
export const PRIORITIES = ['low', 'normal', 'high']
export const REF_SYSTEMS = ['github', 'taskengine', 'hub', 'notes', 'factory', 'url']
export const TONES = ['neutral', 'accent', 'success', 'warning', 'danger']
export const CALLOUT_TONES = ['info', 'success', 'warning', 'danger']
export const SHAPES = ['box', 'round', 'database', 'person', 'decision']
export const QUESTION_TYPES = ['single', 'multi', 'text', 'long-text', 'scale', 'yes-no', 'date']
export const TASK_STATUSES = ['todo', 'in-progress', 'blocked', 'done', 'cancelled']
export const CONTAINERS = ['details', 'columns', 'tabs']
export const INTERACTIVE = ['form', 'quiz', 'options']

export const LIMITS = {
  blocks: 200,
  entryBytes: 512 * 1024,
  text: 2000,
  longText: 20000,
  title: 160,
  summary: 280
}

const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const blockId = /^[a-z0-9][a-z0-9-]{0,63}$/

export const components = {
  markdown: {
    category: 'text',
    summary: 'Body text in a safe Markdown subset.',
    fields: {
      text: 'Required. Headings (## to ####), paragraphs, **bold**, *italic*, `code`, [links](https://...), lists, > quotes, ``` code fences and pipe tables. Raw HTML is shown as text.'
    },
    example: { type: 'markdown', text: '## What changed\n\nThe import now runs **nightly**. See the [runbook](https://example.com/runbook).\n\n- Faster\n- Retries twice' },
    tips: 'One idea per block. Use takeaways or a callout instead of bold paragraphs for key points.'
  },
  takeaways: {
    category: 'text',
    summary: 'Highlighted key points. Put it near the top.',
    fields: { items: 'Required. 1 to 10 plain-text strings.' },
    example: { type: 'takeaways', items: ['Search is 40% faster after the index change.', 'No action needed until the March review.'] },
    tips: 'Lead with the takeaway. Each item is one complete sentence.'
  },
  callout: {
    category: 'text',
    summary: 'A tinted box with an icon for a note, success, warning or risk.',
    fields: { tone: 'info, success, warning or danger. Default info.', title: 'Optional plain text.', text: 'Required plain text.' },
    example: { type: 'callout', tone: 'warning', title: 'Needs a decision', text: 'The trial ends on Friday. Renew or cancel before then.' },
    tips: 'Use danger only for something that is broken or at risk now.'
  },
  code: {
    category: 'text',
    summary: 'A monospace code block with a copy button.',
    fields: { code: 'Required.', language: 'Optional label such as bash or json.', caption: 'Optional plain text.' },
    example: { type: 'code', language: 'bash', code: 'npm test', caption: 'Run before every release.' },
    tips: 'Keep it short. Link to the file for anything long.'
  },
  details: {
    category: 'layout',
    summary: 'A collapsible section.',
    fields: { summary: 'Required. The always-visible line.', blocks: 'Required. 1 or more non-container blocks.' },
    example: { type: 'details', summary: 'How this was measured', blocks: [{ type: 'markdown', text: 'Median of 20 runs on the same machine.' }] },
    tips: 'Hide method and background, never the conclusion.'
  },
  columns: {
    category: 'layout',
    summary: 'Two or three columns side by side on wide screens, stacked on a phone.',
    fields: { columns: 'Required. 2 or 3 objects, each with blocks (non-container blocks).' },
    example: { type: 'columns', columns: [{ blocks: [{ type: 'markdown', text: '**Before**\n\nManual export every Monday.' }] }, { blocks: [{ type: 'markdown', text: '**After**\n\nAutomatic export every night.' }] }] },
    tips: 'Good for before and after, or two short options.'
  },
  tabs: {
    category: 'layout',
    summary: 'A tabbed panel.',
    fields: { tabs: 'Required. 2 to 6 objects, each with label and blocks (non-container blocks).' },
    example: { type: 'tabs', tabs: [{ label: 'Summary', blocks: [{ type: 'markdown', text: 'All checks passed.' }] }, { label: 'Detail', blocks: [{ type: 'markdown', text: 'Twenty checks ran in 4 minutes.' }] }] },
    tips: 'The first tab is what most readers see. Put the important part there.'
  },
  stats: {
    category: 'data',
    summary: 'A row of stat tiles with optional change and sparkline.',
    fields: { items: 'Required. 1 to 6 objects: label, value (number or short text), unit, delta (short text such as "+12%"), trend (up to 60 numbers for a sparkline), tone.' },
    example: { type: 'stats', items: [{ label: 'Open tasks', value: 12, delta: '-3 this week', trend: [18, 16, 15, 15, 12] }, { label: 'Uptime', value: '99.9', unit: '%' }] },
    tips: 'Three tiles read best on a phone.'
  },
  chart: {
    category: 'data',
    summary: 'A bar, stacked bar, line or area chart in the app palette.',
    fields: {
      chart: 'Required. bar, stacked-bar, line or area.',
      title: 'Required. Say what it shows, not what you conclude.',
      unit: 'Optional unit for every value.',
      x: 'Required. 1 to 60 category or time labels.',
      series: 'Required. 1 to 8 objects with name and values (one number per x label). Bar and stacked-bar values must not be negative.',
      note: 'Optional caveat shown under the chart.'
    },
    example: { type: 'chart', chart: 'bar', title: 'Checks needing follow-up', unit: 'checks', x: ['Reporting', 'Search', 'Ingestion'], series: [{ name: 'Follow-ups', values: [5, 2, 1] }] },
    tips: 'One unit per chart. Colours follow series order, so keep the order stable between revisions.'
  },
  table: {
    category: 'data',
    summary: 'A sortable table that scrolls sideways on a phone.',
    fields: {
      columns: 'Required. 1 to 12 objects: key, label, align (left or right), format (text, number, percent, currency, date). percent values are already percentages: 12.5 shows as 12.5%.',
      rows: 'Required. Up to 500 objects keyed by column key. Cells are text, numbers or null.',
      caption: 'Optional plain text.'
    },
    example: { type: 'table', caption: 'Services this week', columns: [{ key: 'name', label: 'Service' }, { key: 'checks', label: 'Checks', format: 'number', align: 'right' }], rows: [{ name: 'Search', checks: 20 }, { name: 'Reporting', checks: 20 }] },
    tips: 'Use a chart when the shape matters more than exact values.'
  },
  progress: {
    category: 'data',
    summary: 'Progress bars for plans and checklists.',
    fields: { items: 'Required. 1 to 20 objects: label, done, total (done no more than total).' },
    example: { type: 'progress', items: [{ label: 'Migration plan', done: 7, total: 10 }] },
    tips: 'Link the plan with a task block or a ref.'
  },
  flow: {
    category: 'diagram',
    summary: 'Boxes and arrows laid out and styled by the app.',
    fields: {
      direction: 'TD (top down, default) or LR (left to right).',
      nodes: 'Required. 1 to 40 objects: id, label, detail, group (a group id), shape (box, round, database, person, decision), tone (neutral, accent, success, warning, danger).',
      edges: 'Up to 80 objects: from, to (node ids), label, style (solid or dashed).',
      groups: 'Optional objects: id, label.'
    },
    example: {
      type: 'flow', direction: 'TD',
      nodes: [{ id: 'agent', label: 'Agent', shape: 'person' }, { id: 'api', label: 'Digest Panel', tone: 'accent' }, { id: 'db', label: 'SQLite', shape: 'database' }, { id: 'you', label: 'You' }],
      edges: [{ from: 'agent', to: 'api', label: 'publish' }, { from: 'api', to: 'db' }, { from: 'api', to: 'you' }, { from: 'you', to: 'agent', label: 'answers', style: 'dashed' }]
    },
    tips: 'Keep it under 12 nodes for a phone. Use tone accent for the part the entry is about.'
  },
  sequence: {
    category: 'diagram',
    summary: 'Messages between actors, in order.',
    fields: { actors: 'Required. 2 to 6 objects: id, label.', steps: 'Required. 1 to 40 objects: from, to (actor ids), text, kind (call, reply or note).' },
    example: { type: 'sequence', actors: [{ id: 'a', label: 'Agent' }, { id: 'p', label: 'Panel' }], steps: [{ from: 'a', to: 'p', text: 'publish_entry' }, { from: 'p', to: 'a', text: 'revision 1', kind: 'reply' }] },
    tips: 'Use it for handoffs between agents or services.'
  },
  layers: {
    category: 'diagram',
    summary: 'An architecture stack. highlight marks the boxes a change touches.',
    fields: { layers: 'Required. 1 to 8 objects: label, boxes (1 to 8 objects: label, tone, highlight).' },
    example: { type: 'layers', layers: [{ label: 'Surfaces', boxes: [{ label: 'Phone app' }, { label: 'MCP' }] }, { label: 'Core', boxes: [{ label: 'Entries', highlight: true }, { label: 'Responses' }] }] },
    tips: 'Top layer is closest to the person.'
  },
  timeline: {
    category: 'diagram',
    summary: 'Dated events for plans and history.',
    fields: { events: 'Required. 1 to 40 objects: date (text), label, detail, status (done, current, planned).' },
    example: { type: 'timeline', events: [{ date: 'March', label: 'Design agreed', status: 'done' }, { date: 'April', label: 'First release', status: 'current' }, { date: 'June', label: 'Phone notifications', status: 'planned' }] },
    tips: 'Put dates in the order they happen.'
  },
  mermaid: {
    category: 'diagram',
    summary: 'Fallback for a diagram no structured type fits. Shown as source with a note.',
    fields: { source: 'Required Mermaid source. %%{init}%% directives are removed.', caption: 'Optional plain text.' },
    example: { type: 'mermaid', source: 'graph TD\n  A[Start] --> B[Finish]' },
    tips: 'Prefer flow, sequence, layers or timeline. Publishing a mermaid block returns a warning.'
  },
  image: {
    category: 'media',
    summary: 'An image uploaded with upload_asset.',
    fields: { asset: 'Required asset id from upload_asset.', alt: 'Required text alternative.', caption: 'Optional plain text.' },
    example: { type: 'image', asset: 'a_example', alt: 'Screenshot of the new settings page' },
    tips: 'PNG, JPEG or WebP up to 5 MB. Use a diagram block instead of a picture of a diagram.'
  },
  options: {
    category: 'media',
    summary: 'Cards that compare options. With ask, the reader picks one and comments.',
    fields: {
      id: 'Required when ask is true.',
      options: 'Required. 2 to 6 objects: id, title, summary, pros (list), cons (list), image (asset id), recommended (true or false).',
      ask: 'Optional. true lets the reader choose; the choice comes back as a response.'
    },
    example: { type: 'options', id: 'layout-choice', ask: true, options: [{ id: 'list', title: 'List layout', summary: 'One column, fastest to scan.', pros: ['Simple'], cons: ['Less visual'], recommended: true }, { id: 'grid', title: 'Grid layout', summary: 'Two columns of cards.', pros: ['Visual'], cons: ['Cramped on phones'] }] },
    tips: 'Mark at most one option recommended, and say why in its summary.'
  },
  task: {
    category: 'media',
    summary: 'A card for a task or issue owned by another system.',
    fields: {
      ref: 'Required object: system (github, taskengine, hub, notes, factory or url), id, url (optional, http or https).',
      title: 'Required.', status: 'Required: todo, in-progress, blocked, done or cancelled.',
      owner: 'Optional.', due: 'Optional date text.', note: 'Optional plain text.'
    },
    example: { type: 'task', ref: { system: 'github', id: 'example/repo#12' }, title: 'Add search filters', status: 'in-progress', owner: 'Build agent' },
    tips: 'The card shows what you knew when you published. The panel never edits the task.'
  },
  form: {
    category: 'interactive',
    summary: 'A question form. Answers come back to you through list_responses.',
    fields: {
      id: 'Required block id.', title: 'Required.', intro: 'Optional plain text.', due: 'Optional date text.',
      questions: 'Required. 1 to 30 objects: id, text, type (single, multi, text, long-text, scale, yes-no, date), options (for single and multi: strings or objects with value, label, hint), allow_other, required, recommended (an option value), show_if ({ question, equals }), scale ({ min, max, min_label, max_label }).'
    },
    example: {
      type: 'form', id: 'release-plan', title: 'Release plan', intro: 'Two quick decisions.',
      questions: [
        { id: 'when', text: 'When should it ship?', type: 'single', options: ['This week', 'Next week'], recommended: 'Next week', required: true },
        { id: 'why', text: 'What would change your mind?', type: 'long-text', show_if: { question: 'when', equals: 'This week' } }
      ]
    },
    tips: 'Every question gets a comment box automatically. Ask the fewest questions that settle the decision.'
  },
  quiz: {
    category: 'interactive',
    summary: 'A learning check with answers and explanations. The score is stored.',
    fields: {
      id: 'Required block id.', title: 'Required.',
      questions: 'Required. 1 to 30 objects: id, text, type (single or multi), options (strings or objects with value and label), answer (a value, or a list for multi), explanation.'
    },
    example: { type: 'quiz', id: 'layers-check', title: 'Quick check', questions: [{ id: 'q1', text: 'Which layer stores revisions?', type: 'single', options: ['Surfaces', 'Core'], answer: 'Core', explanation: 'Revisions are core data that every surface reads.' }] },
    tips: 'Explanations teach more than the score. Write one for every question.'
  }
}

export const BLOCK_TYPES = Object.keys(components)

export const GUIDE = {
  summary: 'Digest Panel shows your entries in the reader\'s phone app. Send content as typed blocks; the app owns every colour, font and layout.',
  rules: [
    'Lead with the takeaway: the summary and a takeaways block come first.',
    'One idea per block. Prefer a structured block (chart, table, flow, timeline) to describing data in prose.',
    'Use a stable key per piece of work. Publishing the same project and key again creates a new revision.',
    'Validate or preview before publishing anything long.',
    'Never send HTML, CSS or colours. Choose meaning with tone, shape or chart type.',
    'Put links to the systems that own the work in refs, and evidence in sources.',
    'Ask questions with a form block in a questions entry, then read answers with list_responses and acknowledge them.'
  ],
  kinds: KINDS,
  limits: LIMITS
}

class Checker {
  constructor() { this.errors = []; this.warnings = [] }
  error(path, message) { this.errors.push({ path, message }) }
  warn(path, message) { this.warnings.push({ path, message }) }

  object(value, path) {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      this.error(path, 'must be an object')
      return false
    }
    return true
  }

  keys(value, path, allowed) {
    for (const key of Object.keys(value)) {
      if (!allowed.includes(key)) this.error(path ? `${path}.${key}` : key, `unknown field; allowed: ${allowed.join(', ')}`)
    }
  }

  text(value, path, { required = true, max = LIMITS.text } = {}) {
    if (value === undefined || value === null) {
      if (required) this.error(path, 'is required')
      return undefined
    }
    if (typeof value !== 'string' || (required && value.trim() === '')) {
      this.error(path, required ? 'must be non-empty text' : 'must be text')
      return undefined
    }
    if (value.length > max) this.error(path, `must be at most ${max} characters`)
    return value
  }

  oneOf(value, path, options, fallback) {
    if (value === undefined) return fallback
    if (!options.includes(value)) {
      this.error(path, `must be one of: ${options.join(', ')}`)
      return fallback
    }
    return value
  }

  bool(value, path, fallback = false) {
    if (value === undefined) return fallback
    if (typeof value !== 'boolean') { this.error(path, 'must be true or false'); return fallback }
    return value
  }

  number(value, path, { required = true, min } = {}) {
    if (value === undefined) { if (required) this.error(path, 'is required'); return undefined }
    if (typeof value !== 'number' || !Number.isFinite(value)) { this.error(path, 'must be a finite number'); return undefined }
    if (min !== undefined && value < min) this.error(path, `must be at least ${min}`)
    return value
  }

  list(value, path, { min = 1, max = 100, required = true } = {}) {
    if (value === undefined) {
      if (required) this.error(path, 'is required')
      return []
    }
    if (!Array.isArray(value)) { this.error(path, 'must be a list'); return [] }
    if (value.length < min) this.error(path, `must have at least ${min} item${min === 1 ? '' : 's'}`)
    if (value.length > max) this.error(path, `must have at most ${max} items`)
    return value.slice(0, max)
  }

  url(value, path, { required = true } = {}) {
    const text = this.text(value, path, { required, max: 2000 })
    if (text === undefined) return undefined
    let parsed
    try { parsed = new URL(text) } catch { parsed = null }
    if (!parsed || !['http:', 'https:'].includes(parsed.protocol)) {
      this.error(path, 'must be an http or https URL')
      return undefined
    }
    return text
  }

  id(value, path, pattern = blockId) {
    const text = this.text(value, path, { max: 64 })
    if (text !== undefined && !pattern.test(text)) this.error(path, 'must be lowercase letters, numbers and hyphens')
    return text
  }
}

function optionList(c, value, path, { min = 2, max = 12 } = {}) {
  return c.list(value, path, { min, max }).map((option, index) => {
    const p = `${path}[${index}]`
    if (typeof option === 'string') {
      c.text(option, p, { max: 200 })
      return { value: option, label: option }
    }
    if (!c.object(option, p)) return { value: '', label: '' }
    c.keys(option, p, ['value', 'label', 'hint'])
    const v = c.text(option.value, `${p}.value`, { max: 200 })
    const label = c.text(option.label, `${p}.label`, { required: false, max: 200 }) ?? v
    const hint = c.text(option.hint, `${p}.hint`, { required: false, max: 300 })
    return hint ? { value: v, label, hint } : { value: v, label }
  })
}

function uniqueIds(c, items, path, field = 'id') {
  const seen = new Set()
  items.forEach((item, index) => {
    const id = item?.[field]
    if (typeof id !== 'string') return
    if (seen.has(id)) c.error(`${path}[${index}].${field}`, `duplicate id "${id}"`)
    seen.add(id)
  })
  return seen
}

function checkQuestion(c, q, path, { quiz = false, ids }) {
  if (!c.object(q, path)) return null
  const allowed = quiz
    ? ['id', 'text', 'type', 'options', 'answer', 'explanation']
    : ['id', 'text', 'type', 'options', 'allow_other', 'required', 'recommended', 'show_if', 'scale']
  c.keys(q, path, allowed)
  const out = { id: c.id(q.id, `${path}.id`), text: c.text(q.text, `${path}.text`, { max: 500 }) }
  out.type = c.oneOf(q.type, `${path}.type`, quiz ? ['single', 'multi'] : QUESTION_TYPES, 'single')
  if (['single', 'multi'].includes(out.type)) {
    out.options = optionList(c, q.options, `${path}.options`)
    uniqueIds(c, out.options, `${path}.options`, 'value')
  } else if (q.options !== undefined) {
    c.error(`${path}.options`, `is only for single and multi questions`)
  }
  const values = new Set((out.options ?? []).map((o) => o.value))
  if (quiz) {
    if (out.type === 'multi') {
      const answer = c.list(q.answer, `${path}.answer`, { min: 1, max: 12 })
      answer.forEach((a, i) => { if (!values.has(a)) c.error(`${path}.answer[${i}]`, 'must be one of the option values') })
      out.answer = answer
    } else {
      out.answer = c.text(q.answer, `${path}.answer`, { max: 200 })
      if (out.answer !== undefined && !values.has(out.answer)) c.error(`${path}.answer`, 'must be one of the option values')
    }
    out.explanation = c.text(q.explanation, `${path}.explanation`, { max: LIMITS.text })
    return out
  }
  out.required = c.bool(q.required, `${path}.required`)
  out.allow_other = c.bool(q.allow_other, `${path}.allow_other`)
  if (q.recommended !== undefined) {
    out.recommended = c.text(q.recommended, `${path}.recommended`, { max: 200 })
    if (out.recommended !== undefined && !values.has(out.recommended)) c.error(`${path}.recommended`, 'must be one of the option values')
  }
  if (q.show_if !== undefined && c.object(q.show_if, `${path}.show_if`)) {
    c.keys(q.show_if, `${path}.show_if`, ['question', 'equals'])
    const target = c.text(q.show_if.question, `${path}.show_if.question`, { max: 64 })
    if (target !== undefined && !ids.has(target)) c.error(`${path}.show_if.question`, `must name an earlier question`)
    if (!['string', 'boolean', 'number'].includes(typeof q.show_if.equals)) c.error(`${path}.show_if.equals`, 'must be text, a number or true/false')
    out.show_if = { question: target, equals: q.show_if.equals }
  }
  if (out.type === 'scale') {
    const scale = q.scale ?? {}
    if (c.object(scale, `${path}.scale`)) {
      c.keys(scale, `${path}.scale`, ['min', 'max', 'min_label', 'max_label'])
      const min = c.number(scale.min ?? 1, `${path}.scale.min`)
      const max = c.number(scale.max ?? 5, `${path}.scale.max`)
      if (Number.isInteger(min) && Number.isInteger(max) && (max <= min || max - min > 10)) c.error(`${path}.scale`, 'max must be above min, with at most 11 points')
      out.scale = { min, max, min_label: c.text(scale.min_label, `${path}.scale.min_label`, { required: false, max: 60 }), max_label: c.text(scale.max_label, `${path}.scale.max_label`, { required: false, max: 60 }) }
    }
  } else if (q.scale !== undefined) {
    c.error(`${path}.scale`, 'is only for scale questions')
  }
  return out
}

function checkRef(c, ref, path) {
  if (!c.object(ref, path)) return null
  c.keys(ref, path, ['system', 'id', 'url', 'label'])
  const out = { system: c.oneOf(ref.system, `${path}.system`, REF_SYSTEMS, undefined), id: c.text(ref.id, `${path}.id`, { max: 300 }) }
  if (ref.system === undefined) c.error(`${path}.system`, 'is required')
  if (ref.url !== undefined) out.url = c.url(ref.url, `${path}.url`)
  if (ref.label !== undefined) out.label = c.text(ref.label, `${path}.label`, { max: 120 })
  if (out.system === 'url' && out.url === undefined && ref.url === undefined) c.error(`${path}.url`, 'is required when system is url')
  return out
}

const blockCheckers = {
  markdown(c, b, p) {
    c.keys(b, p, ['type', 'id', 'text'])
    return { text: c.text(b.text, `${p}.text`, { max: LIMITS.longText }) }
  },
  takeaways(c, b, p) {
    c.keys(b, p, ['type', 'id', 'items'])
    const items = c.list(b.items, `${p}.items`, { max: 10 })
    items.forEach((item, i) => c.text(item, `${p}.items[${i}]`, { max: 500 }))
    return { items }
  },
  callout(c, b, p) {
    c.keys(b, p, ['type', 'id', 'tone', 'title', 'text'])
    return { tone: c.oneOf(b.tone, `${p}.tone`, CALLOUT_TONES, 'info'), title: c.text(b.title, `${p}.title`, { required: false, max: 200 }), text: c.text(b.text, `${p}.text`) }
  },
  code(c, b, p) {
    c.keys(b, p, ['type', 'id', 'language', 'code', 'caption'])
    return { language: c.text(b.language, `${p}.language`, { required: false, max: 40 }), code: c.text(b.code, `${p}.code`, { max: LIMITS.longText }), caption: c.text(b.caption, `${p}.caption`, { required: false }) }
  },
  details(c, b, p, ctx) {
    c.keys(b, p, ['type', 'id', 'summary', 'blocks'])
    return { summary: c.text(b.summary, `${p}.summary`, { max: 200 }), blocks: checkBlocks(c, b.blocks, `${p}.blocks`, { ...ctx, nested: true }) }
  },
  columns(c, b, p, ctx) {
    c.keys(b, p, ['type', 'id', 'columns'])
    const columns = c.list(b.columns, `${p}.columns`, { min: 2, max: 3 }).map((col, i) => {
      if (!c.object(col, `${p}.columns[${i}]`)) return { blocks: [] }
      c.keys(col, `${p}.columns[${i}]`, ['blocks'])
      return { blocks: checkBlocks(c, col.blocks, `${p}.columns[${i}].blocks`, { ...ctx, nested: true }) }
    })
    return { columns }
  },
  tabs(c, b, p, ctx) {
    c.keys(b, p, ['type', 'id', 'tabs'])
    const tabs = c.list(b.tabs, `${p}.tabs`, { min: 2, max: 6 }).map((tab, i) => {
      if (!c.object(tab, `${p}.tabs[${i}]`)) return { label: '', blocks: [] }
      c.keys(tab, `${p}.tabs[${i}]`, ['label', 'blocks'])
      return { label: c.text(tab.label, `${p}.tabs[${i}].label`, { max: 40 }), blocks: checkBlocks(c, tab.blocks, `${p}.tabs[${i}].blocks`, { ...ctx, nested: true }) }
    })
    return { tabs }
  },
  stats(c, b, p) {
    c.keys(b, p, ['type', 'id', 'items'])
    const items = c.list(b.items, `${p}.items`, { max: 6 }).map((item, i) => {
      const ip = `${p}.items[${i}]`
      if (!c.object(item, ip)) return {}
      c.keys(item, ip, ['label', 'value', 'unit', 'delta', 'trend', 'tone'])
      if (typeof item.value === 'number') c.number(item.value, `${ip}.value`)
      else c.text(item.value, `${ip}.value`, { max: 24 })
      const trend = item.trend === undefined ? undefined : c.list(item.trend, `${ip}.trend`, { min: 2, max: 60 })
      trend?.forEach((v, j) => c.number(v, `${ip}.trend[${j}]`))
      return {
        label: c.text(item.label, `${ip}.label`, { max: 60 }), value: item.value,
        unit: c.text(item.unit, `${ip}.unit`, { required: false, max: 20 }),
        delta: c.text(item.delta, `${ip}.delta`, { required: false, max: 40 }),
        trend, tone: c.oneOf(item.tone, `${ip}.tone`, TONES, 'neutral')
      }
    })
    return { items }
  },
  chart(c, b, p) {
    c.keys(b, p, ['type', 'id', 'chart', 'title', 'unit', 'x', 'series', 'note'])
    const chart = c.oneOf(b.chart, `${p}.chart`, ['bar', 'stacked-bar', 'line', 'area'], 'bar')
    if (b.chart === undefined) c.error(`${p}.chart`, 'is required')
    const x = c.list(b.x, `${p}.x`, { max: 60 })
    x.forEach((label, i) => c.text(label, `${p}.x[${i}]`, { max: 60 }))
    const series = c.list(b.series, `${p}.series`, { max: 8 }).map((s, i) => {
      const sp = `${p}.series[${i}]`
      if (!c.object(s, sp)) return { name: '', values: [] }
      c.keys(s, sp, ['name', 'values'])
      const values = c.list(s.values, `${sp}.values`, { max: 60 })
      if (Array.isArray(s.values) && s.values.length !== x.length) c.error(`${sp}.values`, `must have one value per x label (${x.length})`)
      values.forEach((v, j) => {
        if (c.number(v, `${sp}.values[${j}]`) !== undefined && v < 0 && (chart === 'bar' || chart === 'stacked-bar')) c.error(`${sp}.values[${j}]`, 'must not be negative in a bar chart')
      })
      return { name: c.text(s.name, `${sp}.name`, { max: 60 }), values }
    })
    uniqueIds(c, series, `${p}.series`, 'name')
    return { chart, title: c.text(b.title, `${p}.title`, { max: 160 }), unit: c.text(b.unit, `${p}.unit`, { required: false, max: 30 }), x, series, note: c.text(b.note, `${p}.note`, { required: false, max: 500 }) }
  },
  table(c, b, p) {
    c.keys(b, p, ['type', 'id', 'columns', 'rows', 'caption'])
    const columns = c.list(b.columns, `${p}.columns`, { max: 12 }).map((col, i) => {
      const cp = `${p}.columns[${i}]`
      if (!c.object(col, cp)) return {}
      c.keys(col, cp, ['key', 'label', 'align', 'format'])
      return { key: c.text(col.key, `${cp}.key`, { max: 40 }), label: c.text(col.label, `${cp}.label`, { max: 60 }), align: c.oneOf(col.align, `${cp}.align`, ['left', 'right'], 'left'), format: c.oneOf(col.format, `${cp}.format`, ['text', 'number', 'percent', 'currency', 'date'], 'text') }
    })
    uniqueIds(c, columns, `${p}.columns`, 'key')
    const keys = new Set(columns.map((col) => col.key))
    const rows = c.list(b.rows, `${p}.rows`, { min: 0, max: 500 }).map((row, i) => {
      const rp = `${p}.rows[${i}]`
      if (!c.object(row, rp)) return {}
      for (const [key, value] of Object.entries(row)) {
        if (!keys.has(key)) c.error(`${rp}.${key}`, 'is not a column key')
        else if (value !== null && !['string', 'number'].includes(typeof value)) c.error(`${rp}.${key}`, 'must be text, a number or null')
        else if (typeof value === 'string' && value.length > 500) c.error(`${rp}.${key}`, 'must be at most 500 characters')
      }
      return row
    })
    return { columns, rows, caption: c.text(b.caption, `${p}.caption`, { required: false, max: 200 }) }
  },
  progress(c, b, p) {
    c.keys(b, p, ['type', 'id', 'items'])
    const items = c.list(b.items, `${p}.items`, { max: 20 }).map((item, i) => {
      const ip = `${p}.items[${i}]`
      if (!c.object(item, ip)) return {}
      c.keys(item, ip, ['label', 'done', 'total'])
      const done = c.number(item.done, `${ip}.done`, { min: 0 })
      const total = c.number(item.total, `${ip}.total`, { min: 1 })
      if (done !== undefined && total !== undefined && done > total) c.error(`${ip}.done`, 'must not be more than total')
      return { label: c.text(item.label, `${ip}.label`, { max: 120 }), done, total }
    })
    return { items }
  },
  flow(c, b, p) {
    c.keys(b, p, ['type', 'id', 'direction', 'nodes', 'edges', 'groups'])
    const groups = c.list(b.groups, `${p}.groups`, { min: 0, max: 12, required: false }).map((g, i) => {
      if (!c.object(g, `${p}.groups[${i}]`)) return {}
      c.keys(g, `${p}.groups[${i}]`, ['id', 'label'])
      return { id: c.id(g.id, `${p}.groups[${i}].id`), label: c.text(g.label, `${p}.groups[${i}].label`, { max: 60 }) }
    })
    const groupIds = uniqueIds(c, groups, `${p}.groups`)
    const nodes = c.list(b.nodes, `${p}.nodes`, { max: 40 }).map((n, i) => {
      const np = `${p}.nodes[${i}]`
      if (!c.object(n, np)) return {}
      c.keys(n, np, ['id', 'label', 'detail', 'group', 'shape', 'tone'])
      const group = c.text(n.group, `${np}.group`, { required: false, max: 64 })
      if (group !== undefined && !groupIds.has(group)) c.error(`${np}.group`, `unknown group "${group}"`)
      return { id: c.id(n.id, `${np}.id`), label: c.text(n.label, `${np}.label`, { max: 80 }), detail: c.text(n.detail, `${np}.detail`, { required: false, max: 160 }), group, shape: c.oneOf(n.shape, `${np}.shape`, SHAPES, 'box'), tone: c.oneOf(n.tone, `${np}.tone`, TONES, 'neutral') }
    })
    const nodeIds = uniqueIds(c, nodes, `${p}.nodes`)
    const edges = c.list(b.edges, `${p}.edges`, { min: 0, max: 80, required: false }).map((e, i) => {
      const ep = `${p}.edges[${i}]`
      if (!c.object(e, ep)) return {}
      c.keys(e, ep, ['from', 'to', 'label', 'style'])
      for (const end of ['from', 'to']) {
        const id = c.text(e[end], `${ep}.${end}`, { max: 64 })
        if (id !== undefined && !nodeIds.has(id)) c.error(`${ep}.${end}`, `unknown node "${id}"`)
      }
      return { from: e.from, to: e.to, label: c.text(e.label, `${ep}.label`, { required: false, max: 60 }), style: c.oneOf(e.style, `${ep}.style`, ['solid', 'dashed'], 'solid') }
    })
    if (nodes.length > 16) c.warn(`${p}.nodes`, 'more than 16 nodes is hard to read on a phone; consider splitting the diagram')
    return { direction: c.oneOf(b.direction, `${p}.direction`, ['TD', 'LR'], 'TD'), nodes, edges, groups }
  },
  sequence(c, b, p) {
    c.keys(b, p, ['type', 'id', 'actors', 'steps'])
    const actors = c.list(b.actors, `${p}.actors`, { min: 2, max: 6 }).map((a, i) => {
      if (!c.object(a, `${p}.actors[${i}]`)) return {}
      c.keys(a, `${p}.actors[${i}]`, ['id', 'label'])
      return { id: c.id(a.id, `${p}.actors[${i}].id`), label: c.text(a.label, `${p}.actors[${i}].label`, { max: 40 }) }
    })
    const ids = uniqueIds(c, actors, `${p}.actors`)
    const steps = c.list(b.steps, `${p}.steps`, { max: 40 }).map((s, i) => {
      const sp = `${p}.steps[${i}]`
      if (!c.object(s, sp)) return {}
      c.keys(s, sp, ['from', 'to', 'text', 'kind'])
      for (const end of ['from', 'to']) {
        const id = c.text(s[end], `${sp}.${end}`, { max: 64 })
        if (id !== undefined && !ids.has(id)) c.error(`${sp}.${end}`, `unknown actor "${id}"`)
      }
      return { from: s.from, to: s.to, text: c.text(s.text, `${sp}.text`, { max: 200 }), kind: c.oneOf(s.kind, `${sp}.kind`, ['call', 'reply', 'note'], 'call') }
    })
    return { actors, steps }
  },
  layers(c, b, p) {
    c.keys(b, p, ['type', 'id', 'layers'])
    const layers = c.list(b.layers, `${p}.layers`, { max: 8 }).map((l, i) => {
      const lp = `${p}.layers[${i}]`
      if (!c.object(l, lp)) return {}
      c.keys(l, lp, ['label', 'boxes'])
      const boxes = c.list(l.boxes, `${lp}.boxes`, { max: 8 }).map((box, j) => {
        const bp = `${lp}.boxes[${j}]`
        if (!c.object(box, bp)) return {}
        c.keys(box, bp, ['label', 'tone', 'highlight'])
        return { label: c.text(box.label, `${bp}.label`, { max: 60 }), tone: c.oneOf(box.tone, `${bp}.tone`, TONES, 'neutral'), highlight: c.bool(box.highlight, `${bp}.highlight`) }
      })
      return { label: c.text(l.label, `${lp}.label`, { max: 60 }), boxes }
    })
    return { layers }
  },
  timeline(c, b, p) {
    c.keys(b, p, ['type', 'id', 'events'])
    const events = c.list(b.events, `${p}.events`, { max: 40 }).map((e, i) => {
      const ep = `${p}.events[${i}]`
      if (!c.object(e, ep)) return {}
      c.keys(e, ep, ['date', 'label', 'detail', 'status'])
      return { date: c.text(e.date, `${ep}.date`, { max: 40 }), label: c.text(e.label, `${ep}.label`, { max: 120 }), detail: c.text(e.detail, `${ep}.detail`, { required: false, max: 300 }), status: c.oneOf(e.status, `${ep}.status`, ['done', 'current', 'planned'], 'planned') }
    })
    return { events }
  },
  mermaid(c, b, p) {
    c.keys(b, p, ['type', 'id', 'source', 'caption'])
    c.warn(p, 'mermaid is a fallback; prefer flow, sequence, layers or timeline so the diagram matches the app')
    const source = c.text(b.source, `${p}.source`, { max: LIMITS.longText })
    return { source: source?.replace(/%%\{[\s\S]*?\}%%/g, '').trim(), caption: c.text(b.caption, `${p}.caption`, { required: false, max: 200 }) }
  },
  image(c, b, p, ctx) {
    c.keys(b, p, ['type', 'id', 'asset', 'alt', 'caption'])
    const asset = c.text(b.asset, `${p}.asset`, { max: 64 })
    if (asset !== undefined) ctx.assets.push({ id: asset, path: `${p}.asset` })
    return { asset, alt: c.text(b.alt, `${p}.alt`, { max: 300 }), caption: c.text(b.caption, `${p}.caption`, { required: false, max: 300 }) }
  },
  options(c, b, p, ctx) {
    c.keys(b, p, ['type', 'id', 'options', 'ask'])
    const ask = c.bool(b.ask, `${p}.ask`)
    if (ask && b.id === undefined) c.error(`${p}.id`, 'is required when ask is true')
    const options = c.list(b.options, `${p}.options`, { min: 2, max: 6 }).map((o, i) => {
      const op = `${p}.options[${i}]`
      if (!c.object(o, op)) return {}
      c.keys(o, op, ['id', 'title', 'summary', 'pros', 'cons', 'image', 'recommended'])
      const list = (key) => {
        const items = c.list(o[key], `${op}.${key}`, { min: 0, max: 8, required: false })
        items.forEach((item, j) => c.text(item, `${op}.${key}[${j}]`, { max: 200 }))
        return items
      }
      const image = c.text(o.image, `${op}.image`, { required: false, max: 64 })
      if (image !== undefined) ctx.assets.push({ id: image, path: `${op}.image` })
      return { id: c.id(o.id, `${op}.id`), title: c.text(o.title, `${op}.title`, { max: 120 }), summary: c.text(o.summary, `${op}.summary`, { max: 500 }), pros: list('pros'), cons: list('cons'), image, recommended: c.bool(o.recommended, `${op}.recommended`) }
    })
    uniqueIds(c, options, `${p}.options`)
    if (options.filter((o) => o.recommended).length > 1) c.warn(`${p}.options`, 'more than one option is marked recommended')
    return { options, ask }
  },
  task(c, b, p) {
    c.keys(b, p, ['type', 'id', 'ref', 'title', 'status', 'owner', 'due', 'note'])
    return { ref: checkRef(c, b.ref, `${p}.ref`), title: c.text(b.title, `${p}.title`, { max: 200 }), status: c.oneOf(b.status, `${p}.status`, TASK_STATUSES, 'todo'), owner: c.text(b.owner, `${p}.owner`, { required: false, max: 60 }), due: c.text(b.due, `${p}.due`, { required: false, max: 40 }), note: c.text(b.note, `${p}.note`, { required: false, max: 500 }) }
  },
  form(c, b, p) {
    c.keys(b, p, ['type', 'id', 'title', 'intro', 'due', 'questions'])
    if (b.id === undefined) c.error(`${p}.id`, 'is required')
    const ids = new Set()
    const questions = c.list(b.questions, `${p}.questions`, { max: 30 }).map((q, i) => {
      const out = checkQuestion(c, q, `${p}.questions[${i}]`, { ids })
      if (out?.id) {
        if (ids.has(out.id)) c.error(`${p}.questions[${i}].id`, `duplicate id "${out.id}"`)
        ids.add(out.id)
      }
      return out
    })
    return { title: c.text(b.title, `${p}.title`, { max: 160 }), intro: c.text(b.intro, `${p}.intro`, { required: false, max: 1000 }), due: c.text(b.due, `${p}.due`, { required: false, max: 40 }), questions }
  },
  quiz(c, b, p) {
    c.keys(b, p, ['type', 'id', 'title', 'questions'])
    if (b.id === undefined) c.error(`${p}.id`, 'is required')
    const ids = new Set()
    const questions = c.list(b.questions, `${p}.questions`, { max: 30 }).map((q, i) => {
      const out = checkQuestion(c, q, `${p}.questions[${i}]`, { quiz: true, ids })
      if (out?.id) {
        if (ids.has(out.id)) c.error(`${p}.questions[${i}].id`, `duplicate id "${out.id}"`)
        ids.add(out.id)
      }
      return out
    })
    return { title: c.text(b.title, `${p}.title`, { max: 160 }), questions }
  }
}

function checkBlocks(c, value, path, ctx) {
  const blocks = c.list(value, path, { max: LIMITS.blocks })
  const out = []
  blocks.forEach((block, index) => {
    const p = `${path}[${index}]`
    if (!c.object(block, p)) return
    if (!BLOCK_TYPES.includes(block.type)) {
      c.error(`${p}.type`, `unknown block type "${block.type}"; use list_components`)
      return
    }
    if (ctx.nested && CONTAINERS.includes(block.type)) {
      c.error(`${p}.type`, `${block.type} cannot be placed inside another container`)
      return
    }
    ctx.count.n += 1
    const normalized = { type: block.type }
    if (block.id !== undefined) {
      const id = c.id(block.id, `${p}.id`)
      if (id !== undefined) {
        if (ctx.ids.has(id)) c.error(`${p}.id`, `duplicate block id "${id}"`)
        ctx.ids.add(id)
        normalized.id = id
      }
    }
    Object.assign(normalized, blockCheckers[block.type](c, block, p, ctx))
    for (const key of Object.keys(normalized)) if (normalized[key] === undefined) delete normalized[key]
    out.push(normalized)
  })
  return out
}

// Converts a v1 report ({ title, summary, takeaways, sections, sources }) into v2 fields.
export function migrateV1(report) {
  const blocks = []
  if (Array.isArray(report.takeaways)) blocks.push({ type: 'takeaways', items: report.takeaways })
  for (const section of report.sections ?? []) {
    if (section?.type === 'bar') {
      blocks.push({
        type: 'chart', chart: 'bar', title: section.title, unit: section.unit,
        x: (section.values ?? []).map((v) => v?.label),
        series: [{ name: section.unit ?? section.title, values: (section.values ?? []).map((v) => v?.value) }]
      })
    } else {
      blocks.push({ type: 'markdown', text: `## ${section?.title ?? ''}\n\n${section?.body ?? ''}` })
    }
  }
  const { takeaways, sections, ...rest } = report
  return { ...rest, format: FORMAT, kind: report.kind ?? 'report', blocks }
}

const isV1 = (entry) => entry && typeof entry === 'object' && entry.format === undefined && Array.isArray(entry.sections)

// Validates an entry envelope. Project existence and asset existence are checked by the caller
// using the returned `assets` list.
export function validateEntry(input) {
  const c = new Checker()
  let entry = input
  if (isV1(entry)) {
    entry = migrateV1(entry)
    c.warn('format', 'converted from the v1 report format; send digest/v2 entries from now on')
  }
  if (!c.object(entry, '')) return { ok: false, errors: c.errors, warnings: c.warnings }
  const bytes = Buffer.byteLength(JSON.stringify(entry))
  if (bytes > LIMITS.entryBytes) c.error('', `entry is ${bytes} bytes; the limit is ${LIMITS.entryBytes}`)
  c.keys(entry, '', ['format', 'key', 'project', 'kind', 'title', 'summary', 'topics', 'priority', 'refs', 'blocks', 'sources'])
  if (entry.format !== FORMAT) c.error('format', `must be "${FORMAT}"`)
  const key = c.text(entry.key, 'key', { max: 80 })
  if (key !== undefined && !slug.test(key)) c.error('key', 'must be lowercase letters, numbers and single hyphens')
  const project = c.text(entry.project, 'project', { max: 64 })
  if (project !== undefined && !slug.test(project)) c.error('project', 'must be lowercase letters, numbers and single hyphens')
  const topics = c.list(entry.topics, 'topics', { min: 0, max: 10, required: false })
  topics.forEach((t, i) => { if (typeof t !== 'string' || !slug.test(t) || t.length > 40) c.error(`topics[${i}]`, 'must be a lowercase tag such as "release-notes"') })
  const refs = c.list(entry.refs, 'refs', { min: 0, max: 20, required: false }).map((r, i) => checkRef(c, r, `refs[${i}]`))
  const sources = c.list(entry.sources, 'sources', { min: 0, max: 40 }).map((s, i) => {
    if (!c.object(s, `sources[${i}]`)) return {}
    c.keys(s, `sources[${i}]`, ['label', 'url'])
    return { label: c.text(s.label, `sources[${i}].label`, { max: 200 }), url: c.url(s.url, `sources[${i}].url`) }
  })
  const ctx = { ids: new Set(), assets: [], count: { n: 0 }, nested: false }
  const blocks = checkBlocks(c, entry.blocks, 'blocks', ctx)
  if (ctx.count.n > LIMITS.blocks) c.error('blocks', `has ${ctx.count.n} blocks in all; the limit is ${LIMITS.blocks}`)
  const kind = c.oneOf(entry.kind, 'kind', KINDS, undefined)
  if (entry.kind === undefined) c.error('kind', `is required: ${KINDS.join(', ')}`)
  if (kind === 'questions' && !hasType(blocks, 'form')) c.error('blocks', 'a questions entry needs at least one form block')
  const normalized = {
    format: FORMAT, key, project, kind,
    title: c.text(entry.title, 'title', { max: LIMITS.title }),
    summary: c.text(entry.summary, 'summary', { max: LIMITS.summary }),
    topics, priority: c.oneOf(entry.priority, 'priority', PRIORITIES, 'normal'),
    refs, blocks, sources
  }
  return { ok: c.errors.length === 0, errors: c.errors, warnings: c.warnings, entry: normalized, assets: ctx.assets }
}

export function walkBlocks(blocks, visit) {
  for (const block of blocks ?? []) {
    visit(block)
    if (block.type === 'details') walkBlocks(block.blocks, visit)
    if (block.type === 'columns') block.columns.forEach((col) => walkBlocks(col.blocks, visit))
    if (block.type === 'tabs') block.tabs.forEach((tab) => walkBlocks(tab.blocks, visit))
  }
}

export function hasType(blocks, type) {
  let found = false
  walkBlocks(blocks, (b) => { if (b.type === type) found = true })
  return found
}

export function findBlock(blocks, id) {
  let found = null
  walkBlocks(blocks, (b) => { if (b.id === id) found = b })
  return found
}

export function interactiveBlocks(blocks) {
  const out = []
  walkBlocks(blocks, (b) => {
    if (b.type === 'form' || b.type === 'quiz' || (b.type === 'options' && b.ask)) out.push(b)
  })
  return out
}

export function describeComponent(type) {
  const component = components[type]
  if (!component) return null
  return { type, ...component, common: { id: 'Optional block id (lowercase, hyphens). Required for form, quiz and options with ask.' } }
}

export function listComponents() {
  return BLOCK_TYPES.map((type) => ({ type, category: components[type].category, summary: components[type].summary }))
}
