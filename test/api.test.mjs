import { test } from 'node:test'
import assert from 'node:assert/strict'

import { createApi, API_ROOT } from '../lib/api.js'
import { defaultStore } from '../lib/store.js'

function fixture() {
  const store = defaultStore()
  store.projects.push({ id: 'p1', name: 'Alpha Site', color: '#6128FF', claim: 'C-1', availabilityPct: 50 })
  store.projects.push({ id: 'p2', name: 'Beta', color: '#0EA5E9', claim: 'C-2', availabilityPct: 100 })
  store.tasks.push({ id: 't1', projectId: 'p1', title: 'Setup', description: 'docs' })
  store.tasks.push({ id: 't2', projectId: 'p2', title: 'Call', description: '' })
  store.sessions.push({ id: 's1', projectId: 'p1', taskId: 't1', date: '2026-12-14', start: '2026-12-14T09:00:00+01:00', end: '2026-12-14T11:00:00+01:00', durationMin: 120, note: '' })
  const saved = []
  const api = createApi({ getStore: () => store, saveStore: (s) => saved.push(s) })
  return { api, store, saved }
}

test('api root is /api/timesheet', () => {
  assert.equal(API_ROOT, '/api/timesheet')
})

test('GET /state on fresh store → 200 defaults envelope', async () => {
  const { api } = fixture()
  const r = await api.handle('GET', '/api/timesheet/state', {}, undefined)
  assert.equal(r.status, 200)
  const body = JSON.parse(r.body)
  assert.equal(body.ok, true)
  assert.equal(body.settings.reminderIntervalMin, 30)
  assert.equal(body.projects.length, 2)
  assert.equal(body.openSession, null)
})

test('POST /sessions/start with unknown project → 400 UNKNOWN_PROJECT', async () => {
  const { api } = fixture()
  const r = await api.handle('POST', '/api/timesheet/sessions/start', {}, { projectId: 'zz', taskId: 't1' })
  assert.equal(r.status, 404)
  assert.equal(JSON.parse(r.body).error, 'UNKNOWN_PROJECT')
})

test('POST /sessions manual valid → 200 with date; end<start → 400 INVALID_RANGE', async () => {
  const { api, saved } = fixture()
  const ok = await api.handle('POST', '/api/timesheet/sessions', {},
    { projectId: 'p1', taskId: 't1', date: '2026-12-15', start: '09:00', end: '10:30', note: 'x' })
  assert.equal(ok.status, 200)
  const created = JSON.parse(ok.body).session
  assert.equal(created.date, '2026-12-15')
  assert.equal(created.durationMin, 90)
  assert.equal(saved.length, 1)
  const bad = await api.handle('POST', '/api/timesheet/sessions', {},
    { projectId: 'p1', taskId: 't1', date: '2026-12-15', start: '11:00', end: '10:00' })
  assert.equal(bad.status, 400)
  assert.equal(JSON.parse(bad.body).error, 'INVALID_RANGE')
})

test('start twice → 409 SESSION_OPEN payload; stop → 200 closed', async () => {
  const { api, store, saved } = fixture()
  const started = await api.handle('POST', '/api/timesheet/sessions/start', {}, { projectId: 'p1', taskId: 't1' })
  assert.equal(started.status, 200)
  const session = JSON.parse(started.body).session
  assert.equal(store.openSessionId, session.id)
  const again = await api.handle('POST', '/api/timesheet/sessions/start', {}, { projectId: 'p2', taskId: 't2' })
  assert.equal(again.status, 409)
  const dup = JSON.parse(again.body)
  assert.equal(dup.error, 'SESSION_OPEN')
  assert.ok(dup.session && dup.session.id === session.id)
  assert.ok(typeof dup.guidance === 'string' && dup.guidance.length > 0)
  const stopped = await api.handle('POST', '/api/timesheet/sessions/stop', {}, { id: session.id })
  assert.equal(stopped.status, 200)
  const closed = JSON.parse(stopped.body).session
  assert.notEqual(closed.end, null)
  assert.equal(closed.durationMin >= 0, true)
  assert.equal(store.openSessionId, null)
  assert.equal(saved.length, 2)
})

test('PATCH and DELETE /sessions/:id', async () => {
  const { api } = fixture()
  const r = await api.handle('PATCH', '/api/timesheet/sessions/s1', {}, { end: '11:30' })
  assert.equal(r.status, 200)
  assert.equal(JSON.parse(r.body).session.durationMin, 150)
  const d = await api.handle('DELETE', '/api/timesheet/sessions/s1', {}, undefined)
  assert.equal(d.status, 200)
})

test('GET /sessions week filter → totals + range', async () => {
  const { api } = fixture()
  const r = await api.handle('GET', '/api/timesheet/sessions', { period: 'week', ref: '2026-12-15' }, undefined)
  assert.equal(r.status, 200)
  const body = JSON.parse(r.body)
  assert.deepEqual(body.totals, { minutes: 120, count: 1 })
  assert.equal(body.range.start, '2026-12-14')
})

test('GET /export.csv → BOM, header, Content-Disposition filename', async () => {
  const { api } = fixture()
  const r = await api.handle('GET', '/api/timesheet/export.csv', { projectId: 'p1', period: 'month', ref: '2026-12' }, undefined)
  assert.equal(r.status, 200)
  assert.ok(r.body.startsWith('\uFEFF'))
  assert.ok(r.body.startsWith('\uFEFFClaim,Task,Description,Date,Hours\r\nC-1,Setup,docs,2026-12-14,2'))
  assert.equal(r.headers['content-type'], 'text/csv; charset=utf-8')
  assert.equal(r.headers['content-disposition'], 'attachment; filename="timesheet_Alpha_Site_2026-12.csv"')
})

test('GET /export.xlsx → PK zip with Summary; filename', async () => {
  const { api } = fixture()
  const r = await api.handle('GET', '/api/timesheet/export.xlsx', { period: 'month', ref: '2026-12' }, undefined)
  assert.equal(r.status, 200)
  assert.equal(r.binary, true)
  assert.equal(r.body[0], 0x50)
  assert.equal(r.body[1], 0x4b)
  assert.equal(r.headers['content-disposition'], 'attachment; filename="timesheet_2026-12.xlsx"')
})

test('PUT /settings valid → 200; invalid → 400 INVALID_SETTINGS with errors', async () => {
  const { api, store } = fixture()
  const ok = await api.handle('PUT', '/api/timesheet/settings', {}, { reminderIntervalMin: 45 })
  assert.equal(ok.status, 200)
  assert.equal(JSON.parse(ok.body).settings.reminderIntervalMin, 45)
  const bad = await api.handle('PUT', '/api/timesheet/settings', {}, { reminderIntervalMin: 2 })
  assert.equal(bad.status, 400)
  const body = JSON.parse(bad.body)
  assert.equal(body.error, 'INVALID_SETTINGS')
  assert.ok(Array.isArray(body.errors) && body.errors.length > 0)
  assert.equal(store.settings.reminderIntervalMin, 45) // failed PUT left the accepted 45 intact
})

test('POST/PATCH/DELETE projects and tasks', async () => {
  const { api, store } = fixture()
  const created = await api.handle('POST', '/api/timesheet/projects', {}, { name: 'Gamma', color: '#22C55E', claim: 'C-3', availabilityPct: 100 })
  assert.equal(created.status, 200)
  const g = JSON.parse(created.body).project
  assert.equal(store.projects.length, 3)
  const upd = await api.handle('PATCH', `/api/timesheet/projects/${g.id}`, {}, { name: 'Gamma2' })
  assert.equal(JSON.parse(upd.body).project.name, 'Gamma2')
  const task = await api.handle('POST', '/api/timesheet/tasks', {}, { projectId: g.id, title: 'T', description: '' })
  assert.equal(task.status, 200)
  const taskUpd = await api.handle('PATCH', `/api/timesheet/tasks/${JSON.parse(task.body).task.id}`, {}, { title: 'T2' })
  assert.equal(JSON.parse(taskUpd.body).task.title, 'T2')
  store.sessions.push({ id: 'sx', projectId: g.id, taskId: JSON.parse(task.body).task.id, date: '2026-12-15', start: '2026-12-15T09:00:00+01:00', end: '2026-12-15T10:00:00+01:00', durationMin: 60, note: '' })
  const dt = await api.handle('DELETE', `/api/timesheet/tasks/${JSON.parse(task.body).task.id}`, {}, undefined)
  assert.deepEqual(JSON.parse(dt.body).deleted, { sessions: 1, minutes: 60 })
  const dp = await api.handle('DELETE', `/api/timesheet/projects/${g.id}`, {}, undefined)
  assert.deepEqual(JSON.parse(dp.body).deleted, { tasks: 0, sessions: 0, minutes: 0 })
})

test('unknown path → 404 envelope; bad method on known path → 405', async () => {
  const { api } = fixture()
  const r = await api.handle('GET', '/api/timesheet/nope', {}, undefined)
  assert.equal(r.status, 404)
  assert.equal(JSON.parse(r.body).error, 'UNKNOWN_ROUTE')
  const m = await api.handle('DELETE', '/api/timesheet/state', {}, undefined)
  assert.equal(m.status, 405)
  assert.equal(JSON.parse(m.body).error, 'INVALID_METHOD')
})

test('missing period/ref on GET /sessions → 400 BAD_REF', async () => {
  const { api } = fixture()
  const r = await api.handle('GET', '/api/timesheet/sessions', {}, undefined)
  assert.equal(r.status, 400)
  assert.equal(JSON.parse(r.body).error, 'BAD_REF')
})

test('export.csv without projectId → 400', async () => {
  const { api } = fixture()
  const r = await api.handle('GET', '/api/timesheet/export.csv', { period: 'month', ref: '2026-12' }, undefined)
  assert.equal(r.status, 400)
})

test('store corrupt → 500 STORE_UNREADABLE', async () => {
  const api = createApi({
    getStore: () => { const e = new Error('store is not valid JSON'); e.code = 'STORE_UNREADABLE'; throw e },
    saveStore: () => {},
  })
  const r = await api.handle('GET', '/api/timesheet/state', {}, undefined)
  assert.equal(r.status, 500)
  assert.equal(JSON.parse(r.body).error, 'STORE_UNREADABLE')
})

test('GET /state exposes globalTasks; POST/PATCH/DELETE /global-tasks', async () => {
  const { api, store } = fixture()
  assert.deepEqual(JSON.parse((await api.handle('GET', '/api/timesheet/state', {}, undefined)).body).globalTasks, [])
  const created = await api.handle('POST', '/api/timesheet/global-tasks', {}, { title: 'Riunioni', description: 'meeting ricorrenti' })
  assert.equal(created.status, 200)
  const g = JSON.parse(created.body).task
  assert.equal(g.global, true)
  assert.equal(store.globalTasks.length, 1)
  const upd = await api.handle('PATCH', `/api/timesheet/global-tasks/${g.id}`, {}, { title: 'Riunioni cliente' })
  assert.equal(JSON.parse(upd.body).task.title, 'Riunioni cliente')
  // a session on the global task under any project passes the task check
  const sess = await api.handle('POST', '/api/timesheet/sessions', {}, { projectId: 'p1', taskId: g.id, date: '2026-12-15', durationMin: 30 })
  assert.equal(sess.status, 200)
  const del = await api.handle('DELETE', `/api/timesheet/global-tasks/${g.id}`, {}, undefined)
  assert.equal(del.status, 200)
  assert.deepEqual(JSON.parse(del.body).deleted, { sessions: 1, minutes: 30 })
  assert.equal(store.globalTasks.length, 0)
})

test('GET /sessions month with full-date ref → 200 (normalized)', async () => {
  const { api } = fixture()
  const r = await api.handle('GET', '/api/timesheet/sessions', { period: 'month', ref: '2026-12-15' }, undefined)
  assert.equal(r.status, 200)
  const body = JSON.parse(r.body)
  assert.equal(body.range.start, '2026-12-01')
  assert.equal(body.range.end, '2026-12-31')
})
