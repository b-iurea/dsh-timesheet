import { test } from 'node:test'
import assert from 'node:assert/strict'

import { resolveRange, sessionDate, workdayCountIn } from '../lib/period.js'

test('week ref resolves to Monday..Sunday with prev/next Mondays', () => {
  const r = resolveRange('week', '2026-12-15') // Tuesday
  assert.equal(r.start, '2026-12-14')
  assert.equal(r.end, '2026-12-20')
  assert.equal(r.prevRef, '2026-12-07')
  assert.equal(r.nextRef, '2026-12-21')
})

test('week ref given as Monday keeps itself as start', () => {
  const r = resolveRange('week', '2026-12-14')
  assert.equal(r.start, '2026-12-14')
  assert.equal(r.end, '2026-12-20')
})

test('week ref given as Sunday starts the previous Monday', () => {
  const r = resolveRange('week', '2026-12-20')
  assert.equal(r.start, '2026-12-14')
  assert.equal(r.end, '2026-12-20')
})

test('day ref is a single day', () => {
  const r = resolveRange('day', '2026-12-15')
  assert.deepEqual({ start: r.start, end: r.end, prevRef: r.prevRef, nextRef: r.nextRef },
    { start: '2026-12-15', end: '2026-12-15', prevRef: '2026-12-14', nextRef: '2026-12-16' })
})

test('month Feb respects leap years', () => {
  assert.equal(resolveRange('month', '2026-02').end, '2026-02-28')
  assert.equal(resolveRange('month', '2024-02').end, '2024-02-29')
  assert.equal(resolveRange('month', '2026-02').start, '2026-02-01')
})

test('year boundaries: day 2026-12-31 and month 2026-12', () => {
  assert.equal(resolveRange('day', '2026-12-31').nextRef, '2027-01-01')
  assert.equal(resolveRange('month', '2026-12').nextRef, '2027-01')
  assert.equal(resolveRange('month', '2027-01').prevRef, '2026-12')
  assert.equal(resolveRange('month', '2026-12').end, '2026-12-31')
})

test('labels are human strings', () => {
  assert.equal(resolveRange('day', '2026-12-15').label, 'Tue, Dec 15, 2026')
  assert.equal(resolveRange('week', '2026-12-15').label, 'Dec 14 – 20, 2026')
  assert.equal(resolveRange('week', '2026-12-28').label, 'Dec 28, 2026 – Jan 3, 2027')
  assert.equal(resolveRange('month', '2026-12').label, 'December 2026')
})

test('sessionDate takes the date component of the offset stamp', () => {
  assert.equal(sessionDate('2026-12-15T23:59:30+01:00'), '2026-12-15')
  assert.equal(sessionDate('2026-12-15T00:00:00+01:00'), '2026-12-15')
  assert.equal(sessionDate('2026-12-31T23:30:00-05:00'), '2026-12-31')
})

test('workdayCountIn counts only configured workdays', () => {
  assert.equal(workdayCountIn('2026-12-14', '2026-12-20', [1, 2, 3, 4, 5]), 5)
  assert.equal(workdayCountIn('2026-12-14', '2026-12-20', [0, 1, 2, 3, 4, 5, 6]), 7)
  assert.equal(workdayCountIn('2026-12-14', '2026-12-20', [6, 0]), 2)
  assert.equal(workdayCountIn('2026-12-15', '2026-12-15', [1, 2, 3, 4, 5]), 1) // Tue
  assert.equal(workdayCountIn('2026-12-15', '2026-12-15', [1, 3, 5]), 0)       // Tue not in [1,3,5]
  assert.equal(workdayCountIn('2026-12-01', '2026-12-31', [1, 2, 3, 4, 5]), 23)
})

test('invalid period and refs throw TypeError BAD_REF', () => {
  assert.throws(() => resolveRange('quarter', '2026-01'), (e) => e instanceof TypeError && e.message === 'BAD_REF')
  assert.throws(() => resolveRange('week', '2026-13-01'), (e) => e.message === 'BAD_REF')
  assert.throws(() => resolveRange('day', '2026-02-30'), (e) => e.message === 'BAD_REF')
  assert.throws(() => resolveRange('month', '2026-13'), (e) => e.message === 'BAD_REF')
  assert.throws(() => resolveRange('day', 'garbage'), (e) => e.message === 'BAD_REF')
  assert.throws(() => sessionDate('15/12/2026'), (e) => e instanceof TypeError && e.message === 'BAD_REF')
})

test('month accepts a full YYYY-MM-DD ref (normalized to its month)', () => {
  const r = resolveRange('month', '2026-12-16')
  assert.equal(r.start, '2026-12-01')
  assert.equal(r.end, '2026-12-31')
  assert.equal(r.label, 'December 2026')
  assert.equal(r.prevRef, '2026-11')
  assert.equal(r.nextRef, '2027-01')
})
