import { test } from 'node:test'
import assert from 'node:assert/strict'
import { unzipSync } from 'fflate'

import { buildCsv, buildXlsx, sheetName, summaryRows, aggregateSessionRows, round2 } from '../lib/export.js'

const HEADER = 'Claim,Task,Description,Date,Hours'
const dec = new TextDecoder()

test('buildCsv emits BOM, header, CRLF rows', () => {
  const csv = buildCsv([['C-1', 'Setup', 'kickoff docs', '2026-12-15', 1.5]])
  assert.equal(csv, `\uFEFF${HEADER}\r\nC-1,Setup,kickoff docs,2026-12-15,1.5\r\n`)
})

test('buildCsv quotes fields containing comma, quote, newline (RFC 4180)', () => {
  const csv = buildCsv([['C-1', 'Say "hi", ok', 'line1\nline2', '2026-12-15', 0.17]])
  assert.ok(csv.includes('"Say ""hi"", ok"'), csv)
  assert.ok(csv.includes('"line1\nline2"'), csv)
})

test('buildCsv with zero rows returns header only', () => {
  assert.equal(buildCsv([]), `\uFEFF${HEADER}\r\n`)
})

test('sheetName strips illegal chars and caps at 31', () => {
  const n = sheetName('Pro/ject: [X] *?\\')
  assert.ok(!/[[\]:*?/\\]/.test(n), n)
  assert.equal(n, 'Project X')
  const long = sheetName('a'.repeat(40))
  assert.ok(long.length <= 31)
  assert.equal(sheetName(''), 'Sheet')
})

test('buildXlsx zips a valid minimal workbook (2 sheets + Summary)', () => {
  const rowsA = [HEADER.split(','), ['C-1', 'Setup', 'docs', '2026-12-15', 1.5]]
  const rowsB = [HEADER.split(','), ['C-2', 'Call', '', '2026-12-15', 0.5]]
  const summary = { name: 'Summary', rows: [['Project', 'Claim', 'AvailabilityPct', 'DaysWorked', 'TotalHours', 'AvgHoursPerWorkday'], ['Alpha', 'C-1', 50, 1, 1.5, 1.5]] }
  const bytes = buildXlsx([{ name: 'Alpha', rows: rowsA }, { name: 'Beta', rows: rowsB }], summary)
  assert.ok(bytes instanceof Uint8Array)
  const files = unzipSync(bytes)
  const names = Object.keys(files)
  for (const required of ['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels',
    'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml', 'xl/worksheets/sheet3.xml']) {
    assert.ok(names.includes(required), `missing ${required}: got ${names.join(', ')}`)
  }
  const wb = dec.decode(files['xl/workbook.xml'])
  assert.equal((wb.match(/<sheet /g) ?? []).length, 3)
  assert.ok(wb.includes('name="Alpha"') && wb.includes('name="Beta"') && wb.includes('name="Summary"'), wb)
  const s1 = dec.decode(files['xl/worksheets/sheet1.xml'])
  assert.ok(s1.includes('Claim') && s1.includes('Setup') && s1.includes('<v>1.5</v>'), s1)
})

test('summaryRows aggregates per project with averages', () => {
  const store = {
    projects: [
      { id: 'p1', name: 'Alpha', color: '#6128FF', claim: 'C-1', availabilityPct: 50 },
      { id: 'p2', name: 'Beta', color: '#0EA5E9', claim: 'C-2', availabilityPct: 100 },
    ],
    tasks: [],
    sessions: [
      { id: 's1', projectId: 'p1', taskId: 't1', date: '2026-12-14', start: '2026-12-14T09:00:00+01:00', end: '2026-12-14T11:00:00+01:00', durationMin: 120, note: '' },
      { id: 's2', projectId: 'p1', taskId: 't1', date: '2026-12-15', start: '2026-12-15T09:00:00+01:00', end: '2026-12-15T12:00:00+01:00', durationMin: 180, note: '' },
    ],
    settings: { workStart: '09:00', workEnd: '17:30', workDays: [1, 2, 3, 4, 5], reminderIntervalMin: 30, remindersEnabled: true, statusTickEnabled: true, dayMinutes: 480 },
  }
  const rows = summaryRows(store, { start: '2026-12-14', end: '2026-12-20' })
  assert.deepEqual(rows[0], ['Project', 'Claim', 'AvailabilityPct', 'DaysWorked', 'TotalHours', 'AvgHoursPerWorkday'])
  assert.deepEqual(rows[1], ['Alpha', 'C-1', 50, 2, 5, 2.5])
  assert.deepEqual(rows[2], ['Beta', 'C-2', 100, 0, 0, 0])
})

test('aggregateSessionRows merges same day+task, keeps tasks separate, hours', () => {
  const tasks = [
    { id: 't1', projectId: 'p1', title: 'Setup', description: 'docs' },
    { id: 't2', projectId: 'p1', title: 'Call', description: '' },
  ]
  const taskMap = new Map(tasks.map((t) => [t.id, t]))
  const sessions = [
    { id: 'a', projectId: 'p1', taskId: 't1', date: '2026-12-15', start: 'x', end: 'y', durationMin: 30 },
    { id: 'b', projectId: 'p1', taskId: 't1', date: '2026-12-15', start: 'x', end: 'y', durationMin: 60 },
    { id: 'c', projectId: 'p1', taskId: 't2', date: '2026-12-15', start: 'x', end: 'y', durationMin: 30 },
    { id: 'd', projectId: 'p1', taskId: 't1', date: '2026-12-14', start: 'x', end: 'y', durationMin: 120 },
    { id: 'e', projectId: 'p1', taskId: 't1', date: '2026-12-15', start: 'x', end: null, durationMin: 0 },
  ]
  const rows = aggregateSessionRows(sessions, taskMap)
  assert.deepEqual(rows, [
    ['Setup', 'docs', '2026-12-14', 2],
    ['Call', '', '2026-12-15', 0.5],
    ['Setup', 'docs', '2026-12-15', 1.5],
  ])
})

test('aggregateSessionRows marks deleted tasks', () => {
  const rows = aggregateSessionRows([{ id: 'a', projectId: 'p1', taskId: 'zz', date: '2026-12-15', start: 'x', end: 'y', durationMin: 45 }], new Map())
  assert.deepEqual(rows, [['(deleted task)', '', '2026-12-15', round2(45 / 60)]])
})
