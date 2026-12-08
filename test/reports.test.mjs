import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { test } from 'node:test'
import { createReportServer } from '../server.mjs'

test('the viewer receives valid reports and skips invalid drafts', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'visual-reports-'))
  const report = {
    title: 'Reader test',
    summary: 'The first pass is complete.',
    takeaways: ['Three items remain.'],
    sections: [{ type: 'bar', title: 'Remaining', values: [{ label: 'Items', value: 3 }] }],
    sources: []
  }
  await writeFile(join(directory, 'verified.json'), JSON.stringify(report))
  await writeFile(join(directory, 'draft.json'), '{')
  await writeFile(join(directory, 'unsafe.json'), JSON.stringify({
    ...report, sources: [{ label: 'Unsafe', url: 'javascript:alert(1)' }]
  }))
  const server = createReportServer(directory)
  server.listen(0, '127.0.0.1')
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve))
    await rm(directory, { recursive: true, force: true })
  })
  await once(server, 'listening')
  const origin = `http://127.0.0.1:${server.address().port}`

  const page = await fetch(origin)
  assert.equal(page.status, 200)
  assert.match(await page.text(), /Agent Reports/)
  const response = await fetch(`${origin}/api/reports`)
  assert.deepEqual(await response.json(), { reports: [{ ...report, id: 'verified' }], skipped: 2 })
  assert.equal((await fetch(`${origin}/api/reports`, { method: 'POST' })).status, 405)
})
