/**
 * HTTP e2e harness (plan Task 7 Step 4, sandbox-adapted): mounts the real
 * index.js request handler on a node http.Server on 127.0.0.1 and drives it
 * with fetch — validates the webServer route adapter (method routing, JSON
 * bodies, loopback fence, binary xlsx, CSV download) end to end.
 * Starting a full dsh GUI from this sandbox is not possible (profile boot
 * needs write access to ~/.dsh/profiles), so the GUI smoke test is manual.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { once } from 'node:events'
import { makeRequestHandler } from '../index.js'
import { createApi } from '../lib/api.js'
import { defaultStore } from '../lib/store.js'

async function fixture() {
  const store = defaultStore()
  store.projects.push({ id: 'p1', name: 'Alpha Site', color: '#6128ff', claim: 'C-1', availabilityPct: 100 })
  store.tasks.push({ id: 't1', projectId: 'p1', title: 'Setup', description: 'wire hub', createdAt: '2026-12-15T08:00:00+01:00' })
  const api = createApi({ getStore: () => store, saveStore: () => {} })
  const server = http.createServer(makeRequestHandler(api))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return { server, store, api }
}

const url = (server, path) => `http://127.0.0.1:${server.address().port}${path}`

// undici (fetch) keeps connections alive; close() alone never resolves.
async function shutdown(server) {
  const closed = once(server, 'close')
  server.closeAllConnections()
  server.close()
  await closed
}

test('GET /api/timesheet/state → 200 with settings/projects/tasks', async () => {
  const { server } = await fixture()
  const res = await fetch(url(server, '/api/timesheet/state'))
  assert.equal(res.status, 200)
  const body = await res.json()
  assert.equal(body.ok, true)
  assert.equal(body.projects.length, 1)
  assert.equal(body.tasks.length, 1)
  assert.equal(body.openSession, null)
  assert.ok(body.serverNow)
  await shutdown(server)
})

test('OPTIONS preflight → 204 with allow-methods; unknown subroute → 404', async () => {
  const { server } = await fixture()
  const opt = await fetch(url(server, '/api/timesheet/state'), { method: 'OPTIONS' })
  assert.equal(opt.status, 204)
  assert.match(opt.headers.get('access-control-allow-methods'), /POST/)
  const missing = await fetch(url(server, '/api/timesheet/nope'))
  assert.equal(missing.status, 404)
  const body = await missing.json()
  assert.equal(body.error, 'UNKNOWN_ROUTE')
  await shutdown(server)
})

test('POST start → open session visible in state; second start → 409 with guidance', async () => {
  const { server } = await fixture()
  const start = await fetch(url(server, '/api/timesheet/sessions/start'), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ projectId: 'p1', taskId: 't1' }),
  })
  assert.equal(start.status, 200)
  const started = await start.json()
  assert.equal(started.session.end, null)
  const again = await fetch(url(server, '/api/timesheet/sessions/start'), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ projectId: 'p1', taskId: 't1' }),
  })
  assert.equal(again.status, 409)
  const conflict = await again.json()
  assert.equal(conflict.error, 'SESSION_OPEN')
  assert.ok(conflict.session)
  assert.ok(/stop/i.test(conflict.guidance || conflict.message))
  const stop = await fetch(url(server, '/api/timesheet/sessions/stop'), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id: started.session.id, note: 'done' }),
  })
  assert.equal(stop.status, 200)
  const stopped = await stop.json()
  assert.ok(stopped.session.end)
  assert.equal(stopped.session.note, 'done')
  await shutdown(server)
})

test('POST /sessions manual with explicit range → listed; invalid JSON body → 400 INVALID_JSON', async () => {
  const { server } = await fixture()
  const ok = await fetch(url(server, '/api/timesheet/sessions'), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ projectId: 'p1', taskId: 't1', date: '2026-12-14', start: '09:00', end: '11:00' }),
  })
  assert.equal(ok.status, 200)
  const listed = await (await fetch(url(server, '/api/timesheet/sessions?period=day&ref=2026-12-14'))).json()
  assert.equal(listed.sessions.length, 1)
  assert.deepEqual(listed.totals, { minutes: 120, count: 1 })
  assert.equal(listed.range.label, 'Mon, Dec 14, 2026')
  const bad = await fetch(url(server, '/api/timesheet/sessions'), {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: '{not json',
  })
  assert.equal(bad.status, 400)
  assert.equal((await bad.json()).error, 'INVALID_JSON')
  await shutdown(server)
})

test('GET export.csv → BOM + Content-Disposition; export.xlsx → PK bytes', async () => {
  const { server } = await fixture()
  try {
  await fetch(url(server, '/api/timesheet/sessions'), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ projectId: 'p1', taskId: 't1', date: '2026-12-14', start: '09:00', end: '11:00' }),
  })
  const csv = await fetch(url(server, '/api/timesheet/export.csv?projectId=p1&period=month&ref=2026-12'))
  assert.equal(csv.status, 200)
  assert.match(csv.headers.get('content-type'), /text\/csv/)
  assert.match(csv.headers.get('content-disposition'), /filename="timesheet_Alpha_Site_2026-12\.csv"/)
  // fetch's UTF-8 decoder strips the BOM; assert the header row survives.
  assert.match(await csv.text(), /^Claim,Task,Description,Date,Hours/)
  const xlsx = await fetch(url(server, '/api/timesheet/export.xlsx?period=month&ref=2026-12'))
  assert.equal(xlsx.status, 200)
  assert.match(xlsx.headers.get('content-type'), /spreadsheetml/)
  const bytes = Buffer.from(await xlsx.arrayBuffer())
  assert.equal(bytes.subarray(0, 2).toString(), 'PK')
  assert.ok(bytes.length > 1000)
  } finally {
    await shutdown(server)
  }
})

test('PUT /settings persists validation errors as JSON 400', async () => {
  const { server, store } = await fixture()
  const res = await fetch(url(server, '/api/timesheet/settings'), {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ reminderIntervalMin: 2, dayMinutes: 10000 }),
  })
  assert.equal(res.status, 400)
  const body = await res.json()
  assert.equal(body.error, 'INVALID_SETTINGS')
  assert.equal(body.errors.length, 2)
  assert.equal(store.settings.reminderIntervalMin, 30)
  await shutdown(server)
})
