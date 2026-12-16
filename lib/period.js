/**
 * dsh-timesheet — Day/Week/Month period resolution.
 *
 * Pure calendar math (spec §6): start/end are inclusive YYYY-MM-DD strings,
 * refs are `YYYY-MM-DD` (day, week=its Monday) and `YYYY-MM` (month). All
 * arithmetic is done on UTC epoch days so no local-timezone parsing can
 * shift a date. Week is Monday-first (ISO).
 */

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MONTHS_FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const DAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/
const MONTH_RE = /^(\d{4})-(\d{2})$/
// stamp = date + wall-clock time + explicit offset (what the browser sends)
const STAMP_RE = /^(\d{4})-(\d{2})-(\d{2})T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/

const DAY_MS = 86400000
/** Max span for workdayCountIn (~10 years) — guards against runaway loops. */
const MAX_SPAN_DAYS = 3660

function badRef() {
  throw new TypeError('BAD_REF')
}

const pad2 = (n) => String(n).padStart(2, '0')
const ymd = (y, m, d) => `${y}-${pad2(m)}-${pad2(d)}`

const epochDay = (y, m, d) => Date.UTC(y, m - 1, d) / DAY_MS

function fromEpochDay(n) {
  const dt = new Date(n * DAY_MS)
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate(), dow: dt.getUTCDay() }
}

/** Parse `YYYY-MM-DD` and reject impossible dates (2026-02-30 etc.). */
function parseDateRef(ref) {
  const m = DATE_RE.exec(ref)
  if (!m) badRef()
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3])
  if (mo < 1 || mo > 12 || d < 1 || d > 31) badRef()
  const t = Date.UTC(y, mo - 1, d)
  if (Number.isNaN(t)) badRef()
  const dt = new Date(t)
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) badRef()
  return { y, m: mo, d, dow: dt.getUTCDay() }
}

function parseMonthRef(ref) {
  const m = MONTH_RE.exec(ref)
  if (!m) badRef()
  const y = Number(m[1]), mo = Number(m[2])
  if (mo < 1 || mo > 12) badRef()
  return { y, m: mo }
}

function monthLabel(y, m) {
  return `${MONTHS_FULL[m - 1]} ${y}`
}

function weekLabel(start, end) {
  const s = fromEpochDay(epochDay(start.y, start.m, start.d))
  const e = fromEpochDay(epochDay(end.y, end.m, end.d))
  if (s.y === e.y && s.m === e.m) return `${MONTHS_SHORT[s.m - 1]} ${s.d} – ${e.d}, ${s.y}`
  if (s.y === e.y) return `${MONTHS_SHORT[s.m - 1]} ${s.d} – ${MONTHS_SHORT[e.m - 1]} ${e.d}, ${s.y}`
  return `${MONTHS_SHORT[s.m - 1]} ${s.d}, ${s.y} – ${MONTHS_SHORT[e.m - 1]} ${e.d}, ${e.y}`
}

/**
 * Resolve period+ref into an inclusive date range plus the prev/next refs
 * the period bar needs for its ‹ › buttons.
 * @returns {{start:string, end:string, prevRef:string, nextRef:string, label:string}}
 */
export function resolveRange(period, ref) {
  if (typeof period !== 'string' || typeof ref !== 'string') badRef()
  if (period === 'day') {
    const p = parseDateRef(ref)
    const ep = epochDay(p.y, p.m, p.d)
    const prev = fromEpochDay(ep - 1)
    const next = fromEpochDay(ep + 1)
    const s = ymd(p.y, p.m, p.d)
    return {
      start: s, end: s,
      prevRef: ymd(prev.y, prev.m, prev.d),
      nextRef: ymd(next.y, next.m, next.d),
      label: `${DAYS_SHORT[p.dow]}, ${MONTHS_SHORT[p.m - 1]} ${p.d}, ${p.y}`,
    }
  }
  if (period === 'week') {
    const p = parseDateRef(ref)
    const ep = epochDay(p.y, p.m, p.d)
    const monday = ep - ((p.dow + 6) % 7)
    const mondayDate = fromEpochDay(monday)
    const sun = fromEpochDay(monday + 6)
    const prev = fromEpochDay(monday - 7)
    const next = fromEpochDay(monday + 7)
    return {
      start: ymd(mondayDate.y, mondayDate.m, mondayDate.d),
      end: ymd(sun.y, sun.m, sun.d),
      prevRef: ymd(prev.y, prev.m, prev.d),
      nextRef: ymd(next.y, next.m, next.d),
      label: weekLabel(mondayDate, sun),
    }
  }
  if (period === 'month') {
    // Lenient: accept a full YYYY-MM-DD ref and use its year+month (client
    // keeps one running `ref` when switching periods; server normalizes).
    let monthRef = ref
    const dm = DATE_RE.exec(ref)
    if (dm) monthRef = `${dm[1]}-${dm[2]}`
    const { y, m } = parseMonthRef(monthRef)
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate() // day 0 of next month
    let py = y, pm = m - 1
    if (pm < 1) { pm = 12; py -= 1 }
    let ny = y, nm = m + 1
    if (nm > 12) { nm = 1; ny += 1 }
    return {
      start: ymd(y, m, 1), end: ymd(y, m, lastDay),
      prevRef: `${py}-${pad2(pm)}`, nextRef: `${ny}-${pad2(nm)}`,
      label: monthLabel(y, m),
    }
  }
  badRef()
}

/**
 * The `date` a session belongs to: the calendar date component of its start
 * stamp (spec §9 — a session crossing midnight is attributed to the start day).
 */
export function sessionDate(isoWithOffset) {
  const m = STAMP_RE.exec(isoWithOffset)
  if (!m) badRef()
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3])
  const t = Date.UTC(y, mo - 1, d)
  const dt = new Date(t)
  if (Number.isNaN(t) || dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) badRef()
  return `${m[1]}-${m[2]}-${m[3]}`
}

/** Count configured workdays in [start, end] inclusive (both `YYYY-MM-DD`). */
export function workdayCountIn(start, end, workDays) {
  const s = parseDateRef(start)
  const e = parseDateRef(end)
  if (!Array.isArray(workDays)) badRef()
  const epS = epochDay(s.y, s.m, s.d)
  const epE = epochDay(e.y, e.m, e.d)
  if (epE < epS) badRef()
  if (epE - epS > MAX_SPAN_DAYS) badRef()
  const set = new Set()
  for (const d of workDays) {
    if (!Number.isInteger(d) || d < 0 || d > 6) badRef()
    set.add(d)
  }
  let count = 0
  for (let ep = epS; ep <= epE; ep++) {
    if (set.has(fromEpochDay(ep).dow)) count += 1
  }
  return count
}
