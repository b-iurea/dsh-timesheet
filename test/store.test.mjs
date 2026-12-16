import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'

import { defaultStore, loadStore, saveStore, validateSettings } from '../lib/store.js'

function tmpPath() {
  const dir = join(tmpdir(), 'ts-' + randomUUID())
  mkdirSync(dir, { recursive: true })
  return { dir, file: join(dir, 'timesheet.json') }
}

test('loadStore on missing file returns fresh v1 defaults', () => {
  const { file } = tmpPath()
  const s = loadStore(file)
  assert.equal(s.version, 1)
  assert.equal(s.openSessionId, null)
  assert.deepEqual(s.projects, [])
  assert.deepEqual(s.tasks, [])
  assert.deepEqual(s.sessions, [])
  assert.deepEqual(s.settings, {
    workStart: '09:00',
    workEnd: '17:30',
    workDays: [1, 2, 3, 4, 5],
    reminderIntervalMin: 30,
    remindersEnabled: true,
    statusTickEnabled: true,
    dayMinutes: 480,
  })
})

test('defaultStore matches loadStore on missing file', () => {
  assert.deepEqual(defaultStore(), loadStore(join(tmpPath().dir, 'nope.json')))
})

test('save → load round-trip preserves projects, tasks, sessions', () => {
  const { file } = tmpPath()
  const s = loadStore(file)
  s.projects.push({ id: 'p1', name: 'Alpha', color: '#6128FF', claim: 'C-101', availabilityPct: 50 })
  s.projects.push({ id: 'p2', name: 'Beta', color: '#0EA5E9', claim: '', availabilityPct: 100 })
  s.tasks.push({ id: 't1', projectId: 'p1', title: 'Setup', description: 'kickoff docs' })
  s.sessions.push({
    id: 's1', projectId: 'p1', taskId: 't1',
    start: '2026-12-15T09:05:00+01:00', end: '2026-12-15T10:35:00+01:00',
    durationMin: 90, note: 'env + repo setup', date: '2026-12-15',
  })
  saveStore(file, s)
  const r = loadStore(file)
  assert.deepEqual(r.projects, s.projects)
  assert.deepEqual(r.tasks, s.tasks)
  assert.deepEqual(r.sessions, s.sessions)
  assert.deepEqual(r.settings, s.settings)
})

test('saveStore leaves no .tmp-* files behind (atomic rename)', () => {
  const { dir, file } = tmpPath()
  saveStore(file, loadStore(file))
  const left = readdirSync(dir).filter((f) => f.startsWith('timesheet.json.tmp-'))
  assert.deepEqual(left, [])
})

test('saveStore creates missing parent directories', () => {
  const dir = join(tmpdir(), 'ts-' + randomUUID(), 'nested', 'deeper')
  const file = join(dir, 'timesheet.json')
  saveStore(file, defaultStore())
  const r = loadStore(file)
  assert.equal(r.version, 1)
})

test('loadStore on corrupt JSON throws StoreError with STORE_UNREADABLE and path', () => {
  const { file } = tmpPath()
  writeFileSync(file, '{oops')
  assert.throws(
    () => loadStore(file),
    (err) => {
      assert.equal(err.code, 'STORE_UNREADABLE')
      assert.ok(err.message.includes(file), 'message must contain the path')
      return true
    },
  )
})

test('validateSettings accepts the shipped defaults', () => {
  assert.equal(validateSettings({}).ok, true)
  assert.equal(validateSettings({ reminderIntervalMin: 30, dayMinutes: 480 }).ok, true)
})

test('validateSettings rejects out-of-range interval', () => {
  const r = validateSettings({ reminderIntervalMin: 2 })
  assert.equal(r.ok, false)
  assert.ok(r.errors.some((e) => e.includes('reminderIntervalMin')))
  const r2 = validateSettings({ reminderIntervalMin: 999 })
  assert.equal(r2.ok, false)
})

test('validateSettings rejects bad clock strings', () => {
  const r = validateSettings({ workStart: '25:00' })
  assert.equal(r.ok, false)
  assert.ok(r.errors.some((e) => e.includes('workStart')))
  assert.equal(validateSettings({ workEnd: '9:00' }).ok, false)   // needs HH
  assert.equal(validateSettings({ workEnd: '17:60' }).ok, false)
})

test('validateSettings rejects empty/invalid workDays', () => {
  assert.equal(validateSettings({ workDays: [] }).ok, false)
  assert.equal(validateSettings({ workDays: [1, 7] }).ok, false)
  assert.equal(validateSettings({ workDays: [0, 6] }).ok, true)   // weekend-only is legal
})

test('validateSettings rejects non-integer dayMinutes and non-boolean toggles', () => {
  assert.equal(validateSettings({ dayMinutes: 480.5 }).ok, false)
  assert.equal(validateSettings({ dayMinutes: 30 }).ok, false)
  assert.equal(validateSettings({ dayMinutes: 1441 }).ok, false)
  assert.equal(validateSettings({ remindersEnabled: 'yes' }).ok, false)
  assert.equal(validateSettings({ statusTickEnabled: false }).ok, true)
})
