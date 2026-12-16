process.env.TZ = 'Europe/Rome'
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { defaultStore } from '../lib/store.js'
import {
  createProject, updateProject, deleteProject,
  createTask, updateTask, deleteTask,
  createGlobalTask, updateGlobalTask, deleteGlobalTask,
  startSession, stopSession, addManualSession, updateSession, deleteSession,
  updateSettings, listSessions, computeDayTotals,
} from '../lib/model.js'

const NOW = new Date('2026-12-15T09:12:03+01:00')

function seeded() {
  const s = defaultStore()
  s.projects.push({ id: 'p1', name: 'Alpha', color: '#6128FF', claim: 'C-1', availabilityPct: 50 })
  s.projects.push({ id: 'p2', name: 'Beta', color: '#0EA5E9', claim: 'C-2', availabilityPct: 100 })
  s.tasks.push({ id: 't1', projectId: 'p1', title: 'Setup', description: 'docs' })
  s.tasks.push({ id: 't2', projectId: 'p2', title: 'Call', description: '' })
  return s
}

function withSession(s, { id, projectId, taskId, date, start, end, durationMin }) {
  s.sessions.push({ id, projectId, taskId, date, start, end, durationMin, note: '' })
  return s
}

test('createProject stores trimmed fields with generated id', () => {
  const s = defaultStore()
  const { project } = createProject(s, { name: '  Alpha  ', color: '#6128FF', claim: 'C-1', availabilityPct: 50 })
  assert.equal(project.name, 'Alpha')
  assert.match(project.id, /^[0-9a-f-]{36}$/)
  assert.equal(s.projects.length, 1)
})

test('createProject rejects empty name, bad color, out-of-range pct', () => {
  const s = defaultStore()
  assert.throws(() => createProject(s, { name: '   ', color: '#6128FF' }), (e) => e.code === 'INVALID_PROJECT')
  assert.throws(() => createProject(s, { name: 'A', color: 'blue' }), (e) => e.code === 'INVALID_PROJECT')
  assert.throws(() => createProject(s, { name: 'A', color: '#6128FF', availabilityPct: 0 }), (e) => e.code === 'INVALID_PROJECT')
  assert.throws(() => createProject(s, { name: 'A', color: '#6128FF', availabilityPct: 101 }), (e) => e.code === 'INVALID_PROJECT')
})

test('updateProject patches provided fields only', () => {
  const s = seeded()
  const { project } = updateProject(s, 'p1', { name: 'Alpha2', availabilityPct: 75 })
  assert.equal(project.name, 'Alpha2')
  assert.equal(project.availabilityPct, 75)
  assert.equal(project.color, '#6128FF')
  assert.throws(() => updateProject(s, 'nope', { name: 'x' }), (e) => e.code === 'UNKNOWN_PROJECT')
})

test('deleteProject cascades tasks and sessions with exact counts', () => {
  const s = seeded()
  s.tasks.push({ id: 't3', projectId: 'p1', title: 'More', description: '' })
  withSession(s, { id: 's1', projectId: 'p1', taskId: 't1', date: '2026-12-14', start: '2026-12-14T09:00:00+01:00', end: '2026-12-14T09:30:00+01:00', durationMin: 30 })
  withSession(s, { id: 's2', projectId: 'p1', taskId: 't3', date: '2026-12-14', start: '2026-12-14T10:00:00+01:00', end: '2026-12-14T11:24:00+01:00', durationMin: 84 })
  withSession(s, { id: 's3', projectId: 'p2', taskId: 't2', date: '2026-12-14', start: '2026-12-14T11:30:00+01:00', end: '2026-12-14T11:56:00+01:00', durationMin: 26 })
  const { ok, deleted } = deleteProject(s, 'p1')
  assert.equal(ok, true)
  assert.deepEqual(deleted, { tasks: 2, sessions: 2, minutes: 114 })
  assert.equal(s.projects.length, 1)
  assert.equal(s.tasks.length, 1)
  assert.equal(s.sessions.length, 1)
})

test('deleteProject refuses while a session of that project is open', () => {
  const s = seeded()
  const { session } = startSession(s, { projectId: 'p1', taskId: 't1' }, NOW)
  s.openSessionId = session.id
  assert.throws(() => deleteProject(s, 'p1'), (e) => e.code === 'SESSION_OPEN')
})

test('createTask validates project ref and fields', () => {
  const s = defaultStore()
  s.projects.push({ id: 'p1', name: 'A', color: '#6128FF', claim: '', availabilityPct: 100 })
  const { task } = createTask(s, { projectId: 'p1', title: 'Draft plan', description: 'desc' })
  assert.equal(task.projectId, 'p1')
  assert.throws(() => createTask(s, { projectId: 'zz', title: 'x' }), (e) => e.code === 'UNKNOWN_PROJECT')
  assert.throws(() => createTask(s, { projectId: 'p1', title: '  ' }), (e) => e.code === 'INVALID_TASK')
  const { task: t2 } = updateTask(s, task.id, { title: 'Draft v2' })
  assert.equal(t2.title, 'Draft v2')
})

test('deleteTask cascades its sessions', () => {
  const s = seeded()
  withSession(s, { id: 's1', projectId: 'p1', taskId: 't1', date: '2026-12-14', start: '2026-12-14T09:00:00+01:00', end: '2026-12-14T10:30:00+01:00', durationMin: 90 })
  const { deleted } = deleteTask(s, 't1')
  assert.deepEqual(deleted, { sessions: 1, minutes: 90 })
  assert.equal(s.sessions.length, 0)
  assert.throws(() => deleteTask(s, 'nope'), (e) => e.code === 'UNKNOWN_TASK')
})

test('startSession opens with end null, date, durationMin 0', () => {
  const s = seeded()
  const { session } = startSession(s, { projectId: 'p1', taskId: 't1', note: 'go' }, NOW)
  assert.equal(session.start, '2026-12-15T09:12:03+01:00')
  assert.equal(session.end, null)
  assert.equal(session.date, '2026-12-15')
  assert.equal(session.durationMin, 0)
  assert.equal(session.note, 'go')
})

test('startSession twice throws SESSION_OPEN carrying the open session', () => {
  const s = seeded()
  const { session } = startSession(s, { projectId: 'p1', taskId: 't1' }, NOW)
  s.openSessionId = session.id
  assert.throws(
    () => startSession(s, { projectId: 'p2', taskId: 't2' }, NOW),
    (e) => e.code === 'SESSION_OPEN' && e.session && e.session.id === session.id,
  )
})

test('startSession validates refs incl. cross-project task', () => {
  const s = seeded()
  assert.throws(() => startSession(s, { projectId: 'zz', taskId: 't1' }, NOW), (e) => e.code === 'UNKNOWN_PROJECT')
  assert.throws(() => startSession(s, { projectId: 'p2', taskId: 't1' }, NOW), (e) => e.code === 'UNKNOWN_TASK')
})

test('stopSession stamps end and computes durationMin (09:12:03 → 10:05:41 = 54)', () => {
  const s = seeded()
  const { session } = startSession(s, { projectId: 'p1', taskId: 't1' }, NOW)
  s.openSessionId = session.id
  const { session: stopped } = stopSession(s, { id: session.id, note: 'done' }, new Date('2026-12-15T10:05:41+01:00'))
  assert.equal(stopped.end, '2026-12-15T10:05:41+01:00')
  assert.equal(stopped.durationMin, 54)
  assert.equal(stopped.note, 'done')
  assert.equal(s.openSessionId, null)
  assert.throws(() => stopSession(s, { id: session.id }, new Date('2026-12-15T10:06:00+01:00')), (e) => e.code === 'INVALID_SESSION')
})

test('addManualSession computes date and duration from date+clock', () => {
  const s = seeded()
  const { session } = addManualSession(s, { projectId: 'p1', taskId: 't1', date: '2026-12-14', start: '09:00', end: '10:30', note: 'x' })
  assert.equal(session.date, '2026-12-14')
  assert.equal(session.start, '2026-12-14T09:00:00+01:00')
  assert.equal(session.end, '2026-12-14T10:30:00+01:00')
  assert.equal(session.durationMin, 90)
})

test('addManualSession rejects end <= start with same-day message', () => {
  const s = seeded()
  assert.throws(
    () => addManualSession(s, { projectId: 'p1', taskId: 't1', date: '2026-12-14', start: '11:00', end: '10:00' }),
    (e) => e.code === 'INVALID_RANGE' && /same-day/i.test(e.message),
  )
  assert.throws(() => addManualSession(s, { projectId: 'p1', taskId: 't1', date: '2026-12-14', start: '10:00', end: '10:00' }), (e) => e.code === 'INVALID_RANGE')
  assert.throws(() => addManualSession(s, { projectId: 'p1', taskId: 't1', date: '2026-14-01', start: '09:00', end: '10:00' }), (e) => e.code === 'INVALID_RANGE')
})

test('addManualSession quick mode: date+durationMin stores anchored session', () => {
  const s = seeded()
  const { session } = addManualSession(s, { projectId: 'p1', taskId: 't1', date: '2026-12-14', durationMin: 90, note: 'n' })
  assert.equal(session.durationMin, 90)
  assert.equal(session.date, '2026-12-14')
  assert.equal(session.quick, true)
  assert.match(session.start, /^2026-12-14T00:00:00/)
  assert.equal(session.end, session.start)
  const day = listSessions(s, { period: 'day', ref: '2026-12-14' })
  assert.equal(day.totals.minutes, 90)
  assert.equal(day.totals.count, 1)
})

test('addManualSession quick mode rejects bad durations and bad dates', () => {
  const s = seeded()
  for (const bad of [0, -5, 1441, 90.5, '90']) {
    assert.throws(() => addManualSession(s, { projectId: 'p1', taskId: 't1', date: '2026-12-14', durationMin: bad }),
      (e) => e.code === 'INVALID_RANGE', `durationMin=${bad}`)
  }
  assert.throws(() => addManualSession(s, { projectId: 'p1', taskId: 't1', date: '2026-13-40', durationMin: 90 }),
    (e) => e.code === 'INVALID_RANGE')
})

test('updateSession durationMin-only patch recomputes end and keeps start', () => {
  const s = seeded()
  const { session } = addManualSession(s, { projectId: 'p1', taskId: 't1', date: '2026-12-14', start: '09:00', end: '10:00' })
  const before = session.start
  const { session: edited } = updateSession(s, session.id, { durationMin: 30 })
  assert.equal(edited.durationMin, 30)
  assert.equal(edited.start, before)
  assert.match(edited.end, /T09:30:00/)
  assert.throws(() => updateSession(s, session.id, { durationMin: 0 }), (e) => e.code === 'INVALID_RANGE')
})

test('updateSession revalidates and recomputes duration keeping offset; open session not resizable', () => {
  const s = seeded()
  withSession(s, { id: 's1', projectId: 'p1', taskId: 't1', date: '2026-12-14', start: '2026-12-14T09:00:00+01:00', end: '2026-12-14T10:00:00+01:00', durationMin: 60 })
  const { session } = updateSession(s, 's1', { end: '10:30', note: 'longer' })
  assert.equal(session.end, '2026-12-14T10:30:00+01:00')
  assert.equal(session.durationMin, 90)
  assert.equal(session.note, 'longer')
  assert.throws(() => updateSession(s, 's1', { start: '12:00', end: '10:00' }), (e) => e.code === 'INVALID_RANGE')
  const open = startSession(s, { projectId: 'p1', taskId: 't1' }, NOW)
  s.openSessionId = open.session.id
  const { session: edited } = updateSession(s, open.session.id, { note: 'note on open ok' })
  assert.equal(edited.note, 'note on open ok')
  assert.throws(() => updateSession(s, open.session.id, { end: '10:00' }), (e) => e.code === 'SESSION_OPEN')
})

test('deleteSession removes and returns ok', () => {
  const s = seeded()
  withSession(s, { id: 's1', projectId: 'p1', taskId: 't1', date: '2026-12-14', start: '2026-12-14T09:00:00+01:00', end: '2026-12-14T10:00:00+01:00', durationMin: 60 })
  assert.equal(deleteSession(s, 's1').ok, true)
  assert.equal(s.sessions.length, 0)
  assert.throws(() => deleteSession(s, 's1'), (e) => e.code === 'UNKNOWN_SESSION')
})

test('updateSettings validates via store.validateSettings', () => {
  const s = seeded()
  const { settings } = updateSettings(s, { reminderIntervalMin: 45 })
  assert.equal(settings.reminderIntervalMin, 45)
  assert.equal(settings.workStart, '09:00')
  assert.throws(
    () => updateSettings(s, { reminderIntervalMin: 2 }),
    (e) => e.code === 'INVALID_SETTINGS' && Array.isArray(e.errors) && e.errors.length > 0,
  )
})

test('listSessions week filter excludes previous Sunday; totals sum', () => {
  const s = seeded()
  withSession(s, { id: 'a', projectId: 'p1', taskId: 't1', date: '2026-12-13', start: '2026-12-13T09:00:00+01:00', end: '2026-12-13T09:30:00+01:00', durationMin: 30 })
  withSession(s, { id: 'b', projectId: 'p1', taskId: 't1', date: '2026-12-14', start: '2026-12-14T09:00:00+01:00', end: '2026-12-14T09:54:00+01:00', durationMin: 54 })
  withSession(s, { id: 'c', projectId: 'p2', taskId: 't2', date: '2026-12-15', start: '2026-12-15T10:00:00+01:00', end: '2026-12-15T11:30:00+01:00', durationMin: 90 })
  const r = listSessions(s, { period: 'week', ref: '2026-12-15' })
  assert.deepEqual(r.sessions.map((x) => x.id), ['c', 'b']) // start desc
  assert.deepEqual(r.totals, { minutes: 144, count: 2 })
  assert.equal(r.range.start, '2026-12-14')
  assert.equal(r.range.end, '2026-12-20')
  const byProject = listSessions(s, { period: 'week', ref: '2026-12-15', projectId: 'p1' })
  assert.deepEqual(byProject.totals, { minutes: 54, count: 1 })
  const byTask = listSessions(s, { period: 'month', ref: '2026-12', taskId: 't2' })
  assert.deepEqual(byTask.totals, { minutes: 90, count: 1 })
})

test('computeDayTotals groups minutes per project for a date', () => {
  const s = seeded()
  withSession(s, { id: 'a', projectId: 'p1', taskId: 't1', date: '2026-12-15', start: '2026-12-15T09:00:00+01:00', end: '2026-12-15T10:30:00+01:00', durationMin: 90 })
  withSession(s, { id: 'b', projectId: 'p2', taskId: 't2', date: '2026-12-15', start: '2026-12-15T11:00:00+01:00', end: '2026-12-15T11:30:00+01:00', durationMin: 30 })
  withSession(s, { id: 'c', projectId: 'p1', taskId: 't1', date: '2026-12-14', start: '2026-12-14T09:00:00+01:00', end: '2026-12-14T09:30:00+01:00', durationMin: 30 })
  assert.deepEqual(computeDayTotals(s, '2026-12-15').byProject, { p1: { minutes: 90 }, p2: { minutes: 30 } })
})

// ---- v0.3: global tasks ----
test('createGlobalTask validates title and stores global flag', () => {
  const store = seeded()
  const r = createGlobalTask(store, { title: ' Riunioni ', description: 'meeting' })
  assert.equal(r.task.title, 'Riunioni')
  assert.equal(r.task.global, true)
  assert.equal(store.globalTasks.length, 1)
  assert.throws(() => createGlobalTask(store, { title: '  ' }), (e) => e.code === 'INVALID_TASK')
})

test('sessions may reference a global task with any existing project', () => {
  const store = seeded()
  const g = createGlobalTask(store, { title: 'Email' }).task
  const r = addManualSession(store, { projectId: store.projects[0].id, taskId: g.id, date: '2026-12-15', durationMin: 30 })
  assert.equal(r.session.durationMin, 30)
  assert.throws(() => addManualSession(store, { projectId: store.projects[0].id, taskId: 'ghost', date: '2026-12-15', durationMin: 30 }),
    (e) => e.code === 'UNKNOWN_TASK')
  const st2 = startSession(store, { projectId: store.projects[0].id, taskId: g.id }, new Date('2026-12-15T09:00:00'))
  assert.equal(st2.session.taskId, g.id)
})

test('updateGlobalTask + deleteGlobalTask cascade sessions', () => {
  const store = seeded()
  const g = createGlobalTask(store, { title: 'Email' }).task
  addManualSession(store, { projectId: store.projects[0].id, taskId: g.id, date: '2026-12-15', durationMin: 25 })
  const u = updateGlobalTask(store, g.id, { title: 'Email cliente' })
  assert.equal(u.task.title, 'Email cliente')
  assert.throws(() => updateGlobalTask(store, g.id, { zzz: 1 }), (e) => e.code === 'INVALID_TASK')
  const d = deleteGlobalTask(store, g.id)
  assert.deepEqual(d.deleted, { sessions: 1, minutes: 25 })
  assert.equal(store.globalTasks.length, 0)
  assert.equal(store.sessions.length, 0)
})
