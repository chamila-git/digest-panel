const list = document.querySelector('#report-list')
const article = document.querySelector('#report')
const status = document.querySelector('#status')
const numberFormat = new Intl.NumberFormat('en-AU', { maximumSignificantDigits: 8 })

function element(tag, text, className) {
  const node = document.createElement(tag)
  if (text !== undefined) node.textContent = text
  if (className) node.className = className
  return node
}

function renderSection(section) {
  const block = element('section', undefined, 'card')
  block.append(element('h2', section.title))
  if (section.type === 'text') {
    block.append(element('p', section.body, 'body-text'))
    return block
  }

  const max = section.values.reduce((largest, entry) => Math.max(largest, entry.value), 0) || 1
  if (section.unit) block.append(element('p', section.unit, 'unit'))
  const chart = element('ul', undefined, 'chart')
  for (const { label, value } of section.values) {
    const row = element('li')
    const caption = element('div', undefined, 'chart-label')
    caption.append(element('span', label), element('strong', numberFormat.format(value)))
    const meter = element('meter')
    meter.max = max
    meter.value = value
    meter.setAttribute('aria-hidden', 'true')
    row.append(caption, meter)
    chart.append(row)
  }
  block.append(chart)
  return block
}

function renderReport(report) {
  const heading = element('h1', report.title)
  heading.id = 'report-title'
  const summary = element('p', report.summary, 'summary')
  const takeaways = element('section', undefined, 'takeaways')
  const points = element('ul')
  for (const point of report.takeaways) points.append(element('li', point))
  takeaways.append(element('h2', 'Key takeaways'), points)
  article.replaceChildren(heading, summary, takeaways, ...report.sections.map(renderSection))

  if (report.sources.length) {
    const sources = element('section', undefined, 'card')
    const links = element('ul', undefined, 'sources')
    for (const source of report.sources) {
      const item = element('li')
      const link = element('a', source.label)
      link.href = source.url
      item.append(link)
      links.append(item)
    }
    sources.append(element('h2', 'Sources'), links)
    article.append(sources)
  }
}

async function load() {
  try {
    const response = await fetch('/api/reports')
    if (!response.ok) throw new Error()
    const { reports, skipped } = await response.json()
    status.textContent = skipped ? `Reports skipped because of invalid data: ${skipped}` : ''
    if (!reports.length) {
      status.textContent = skipped ? `No valid reports. Skipped: ${skipped}` : 'No reports yet.'
      return
    }
    const links = reports.map((report) => {
      const label = report.id === 'example-service-review' ? `${report.title} (example)` : report.title
      const link = element('a', label)
      link.href = `#${report.id}`
      return link
    })
    list.replaceChildren(...links)

    function showSelected() {
      const report = reports.find(({ id }) => id === location.hash.slice(1)) ?? reports[0]
      for (const link of links) {
        if (link.hash === `#${report.id}`) link.setAttribute('aria-current', 'true')
        else link.removeAttribute('aria-current')
      }
      renderReport(report)
    }

    window.addEventListener('hashchange', showSelected)
    showSelected()
  } catch {
    status.textContent = 'Could not load reports. Refresh to try again.'
  }
}

load()
