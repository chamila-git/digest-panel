import { readFile, readdir } from 'node:fs/promises'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const example = new URL('./examples/service-review.json', import.meta.url)
const defaultDirectory = fileURLToPath(new URL('./reports/', import.meta.url))
const assets = new Map([
  ['/', ['index.html', 'text/html']],
  ['/viewer.js', ['viewer.js', 'text/javascript']],
  ['/styles.css', ['styles.css', 'text/css']]
])

const isText = (value) => typeof value === 'string' && value.trim().length > 0
const isList = (value, check) => Array.isArray(value) && value.length > 0 && value.every(check)

function isSource(source) {
  if (!isText(source?.label) || !isText(source.url)) return false
  return ['https:', 'http:'].includes(URL.parse(source.url)?.protocol)
}

function isSection(section) {
  if (!isText(section?.title)) return false
  if (section.type === 'text') return isText(section.body)
  return section.type === 'bar'
    && (section.unit === undefined || isText(section.unit))
    && isList(section.values, (entry) => isText(entry?.label)
      && Number.isFinite(entry.value) && entry.value >= 0)
}

function isReport(report) {
  return isText(report?.title) && isText(report.summary) && isList(report.takeaways, isText)
    && isList(report.sections, isSection) && Array.isArray(report.sources)
    && report.sources.every(isSource)
}

async function loadReports(directory) {
  const entries = await readdir(directory, { withFileTypes: true }).catch((error) => {
    if (error.code === 'ENOENT') return []
    throw error
  })
  const files = entries
    .filter((entry) => entry.isFile() && /^[a-z0-9]+(?:-[a-z0-9]+)*\.json$/.test(entry.name)
      && entry.name !== 'example-service-review.json')
    .map((entry) => entry.name)
    .sort()

  const results = await Promise.all(files.map(async (name) => {
    try {
      const report = JSON.parse(await readFile(join(directory, name), 'utf8'))
      return isReport(report) ? { ...report, id: name.slice(0, -5) } : null
    } catch (error) {
      if (error instanceof SyntaxError || error.code === 'ENOENT') return null
      throw error
    }
  }))
  const reports = results.filter(Boolean)
  const skipped = files.length - reports.length
  if (directory === defaultDirectory) {
    reports.push({ ...JSON.parse(await readFile(example, 'utf8')), id: 'example-service-review' })
  }
  return { reports, skipped }
}

export function createReportServer(directory = defaultDirectory) {
  return createServer(async (request, response) => {
    response.setHeader('Cache-Control', 'no-store')
    response.setHeader('X-Content-Type-Options', 'nosniff')
    response.setHeader('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'")

    if (request.method !== 'GET') {
      response.writeHead(405, { Allow: 'GET' }).end()
      return
    }

    const path = request.url.split('?')[0]
    try {
      if (path === '/api/reports') {
        const data = await loadReports(directory)
        response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(data))
        return
      }
      const asset = assets.get(path)
      if (!asset) {
        response.writeHead(404).end()
        return
      }
      const [name, mime] = asset
      const contents = await readFile(new URL(`./public/${name}`, import.meta.url))
      response.writeHead(200, { 'Content-Type': `${mime}; charset=utf-8` }).end(contents)
    } catch {
      response.writeHead(500).end('Unable to load reports.')
    }
  })
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const port = Number(process.env.PORT ?? 4173)
  createReportServer().listen(port, '127.0.0.1', function () {
    console.log(`Agent Reports is available at http://127.0.0.1:${this.address().port}`)
  })
}
