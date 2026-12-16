/**
 * dsh-timesheet — domain model.
 *
 * Pure functions over the plain Store object (Task 2) — no fs, no http here.
 * Every mutator takes (store, payload, now), validates FIRST, mutates after,
 * and returns {store, …result} (lib/api.js saves only when a mutation returns).
 * Errors are Model with a machine code the API maps to HTTP.
 */
import { validateSettings } from './store.js'
import { resolveRange, sessionDate } from './period.js'
import { randomUUID } from 'node:crypto'

/** API-mappable domain error. `code` is stable, `message` is human prose. */
export class Model extends Error {
  constructor(code, message, extra = {}) {
    super(message)
    this.name = 'Model'
    this.code = code
    Object.assign(this, extra)
  }
}

const CLOCK_RE = /^([01]\d|2[0-3]):[0-5]\d$/
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const COLOR_RE = /^#[0-9a-fA-F]{6}$/

const pad2 = (n) => String(n).padStart(2, '0')
const MAX_NAME = 120
const MAX_TEXT = 2000

/** ISO stamp (local components + explicit offset) for a Date. */
function isoStamp(d) {
  const off = -d.getTimezoneOffset()
  const sign = off >= 0 ? '+' : '-'
  const ao = Math.abs(off)
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
    + `T${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`
    + `${sign}${pad2(Math.floor(ao / 60))}:${pad2(ao % 60)}`
}

/** The `±HH:MM` (or Z) offset suffix of an ISO stamp. */
function offsetOf(iso) {
  const m = /(Z|[+-]\d{2}:\d{2})$/.exec(iso)
  return m ? m[1] : '+00:00'
}

/** Build a stamp from date + HH:MM reusing an existing stamp's offset (stable display). */
function stampFromParts(dateStr, hhmm, offset) {
  return `${dateStr}T${hhmm}:00${offset}`
}

/** Global duration formula: whole minutes, rounded. */
function minutesBetween(startIso, endIso) {
  return Math.round((Date.parse(endIso) - Date.parse(startIso)) / 60000)
}

const findProject = (store, id) => store.projects.find((p) => p.id === id) ?? null
const findTask = (store, id) => store.tasks.find((t) => t.id === id) ?? null
const findGlobalTask = (store, id) => (store.globalTasks ?? []).find((t) => t.id === id) ?? null
const findSession = (store, id) => store.sessions.find((s) => s.id === id) ?? null

/**
 * Logging guard: the taskId must exist AND be usable with projectId —
 * a task of that project, or any GLOBAL task (shared across all projects).
 */
function assertTaskBelongsToProject(store, projectId, taskId) {
  const task = findTask(store, taskId)
  if (task) {
    if (task.projectId !== projectId) throw new Model('UNKNOWN_TASK', `Task ${taskId} does not belong to project ${projectId}`)
    return
  }
  if (findGlobalTask(store, taskId)) return
  throw new Model('UNKNOWN_TASK', `Task ${taskId} does not exist`)
}

// ---------------------------------------------------------------- projects

export function createProject(store, payload) {
  const name = typeof payload?.name === 'string' ? payload.name.trim() : ''
  if (!name) throw new Model('INVALID_PROJECT', 'Project name is required')
  if (name.length > MAX_NAME) throw new Model('INVALID_PROJECT', `Project name is too long (max ${MAX_NAME})`)
  const color = typeof payload?.color === 'string' ? payload.color : ''
  if (!COLOR_RE.test(color)) throw new Model('INVALID_PROJECT', 'color must be a #RRGGBB hex string')
  const availabilityPct = payload?.availabilityPct === undefined ? 100 : payload.availabilityPct
  if (!Number.isInteger(availabilityPct) || availabilityPct < 1 || availabilityPct > 100) {
    throw new Model('INVALID_PROJECT', 'availabilityPct must be an integer between 1 and 100')
  }
  const claim = typeof payload?.claim === 'string' ? payload.claim.trim().slice(0, MAX_TEXT) : ''
  const project = { id: randomUUID(), name, color, claim, availabilityPct }
  store.projects.push(project)
  return { store, project }
}

export function updateProject(store, id, patch) {
  const project = findProject(store, id)
  if (!project) throw new Model('UNKNOWN_PROJECT', `Project ${id} does not exist`)
  const allowed = ['name', 'color', 'claim', 'availabilityPct']
  for (const key of Object.keys(patch ?? {})) {
    if (!allowed.includes(key)) throw new Model('INVALID_PROJECT', `unknown project field "${key}"`)
  }
  if (patch.name !== undefined) {
    const name = typeof patch.name === 'string' ? patch.name.trim() : ''
    if (!name || name.length > MAX_NAME) throw new Model('INVALID_PROJECT', 'Project name must be 1–120 characters')
    project.name = name
  }
  if (patch.color !== undefined) {
    if (typeof patch.color !== 'string' || !COLOR_RE.test(patch.color)) throw new Model('INVALID_PROJECT', 'color must be a #RRGGBB hex string')
    project.color = patch.color
  }
  if (patch.claim !== undefined) {
    if (typeof patch.claim !== 'string') throw new Model('INVALID_PROJECT', 'claim must be a string')
    project.claim = patch.claim.trim().slice(0, MAX_TEXT)
  }
  if (patch.availabilityPct !== undefined) {
    const v = patch.availabilityPct
    if (!Number.isInteger(v) || v < 1 || v > 100) throw new Model('INVALID_PROJECT', 'availabilityPct must be an integer between 1 and 100')
    project.availabilityPct = v
  }
  return { store, project }
}

export function deleteProject(store, id) {
  const project = findProject(store, id)
  if (!project) throw new Model('UNKNOWN_PROJECT', `Project ${id} does not exist`)
  const open = findSession(store, store.openSessionId)
  if (open && open.projectId === id) {
    throw new Model('SESSION_OPEN', 'Stop the running timer before deleting this project', { session: open })
  }
  const tasks = store.tasks.filter((t) => t.projectId === id)
  const sessions = store.sessions.filter((s) => s.projectId === id)
  const minutes = sessions.reduce((acc, s) => acc + (s.durationMin || 0), 0)
  const taskIds = new Set(tasks.map((t) => t.id))
  store.tasks = store.tasks.filter((t) => t.projectId !== id)
  store.sessions = store.sessions.filter((s) => s.projectId !== id)
  store.projects = store.projects.filter((p) => p.id !== id)
  void taskIds
  return { store, ok: true, deleted: { tasks: tasks.length, sessions: sessions.length, minutes } }
}

// -------------------------------------------------------------------- tasks

export function createTask(store, payload) {
  const projectId = payload?.projectId
  if (!findProject(store, projectId)) throw new Model('UNKNOWN_PROJECT', `Project ${projectId} does not exist`)
  const title = typeof payload?.title === 'string' ? payload.title.trim() : ''
  if (!title || title.length > MAX_NAME) throw new Model('INVALID_TASK', 'Task title must be 1–120 characters')
  let description = typeof payload?.description === 'string' ? payload.description.trim() : ''
  if (description.length > MAX_TEXT) description = description.slice(0, MAX_TEXT)
  const task = { id: randomUUID(), projectId, title, description }
  store.tasks.push(task)
  return { store, task }
}

export function updateTask(store, id, patch) {
  const task = findTask(store, id)
  if (!task) throw new Model('UNKNOWN_TASK', `Task ${id} does not exist`)
  for (const key of Object.keys(patch ?? {})) {
    if (!['title', 'description'].includes(key)) throw new Model('INVALID_TASK', `unknown task field "${key}"`)
  }
  if (patch.title !== undefined) {
    const title = typeof patch.title === 'string' ? patch.title.trim() : ''
    if (!title || title.length > MAX_NAME) throw new Model('INVALID_TASK', 'Task title must be 1–120 characters')
    task.title = title
  }
  if (patch.description !== undefined) {
    if (typeof patch.description !== 'string') throw new Model('INVALID_TASK', 'description must be a string')
    task.description = patch.description.trim().slice(0, MAX_TEXT)
  }
  return { store, task }
}

export function createGlobalTask(store, payload) {
  const title = typeof payload?.title === 'string' ? payload.title.trim() : ''
  if (!title || title.length > MAX_NAME) throw new Model('INVALID_TASK', 'Task title must be 1–120 characters')
  let description = typeof payload?.description === 'string' ? payload.description.trim() : ''
  if (description.length > MAX_TEXT) description = description.slice(0, MAX_TEXT)
  const task = { id: randomUUID(), global: true, title, description }
  store.globalTasks = store.globalTasks ?? []
  store.globalTasks.push(task)
  return { store, task }
}

export function updateGlobalTask(store, id, patch) {
  const task = findGlobalTask(store, id)
  if (!task) throw new Model('UNKNOWN_TASK', `Global task ${id} does not exist`)
  for (const key of Object.keys(patch ?? {})) {
    if (!['title', 'description'].includes(key)) throw new Model('INVALID_TASK', `unknown task field "${key}"`)
  }
  if (patch.title !== undefined) {
    const title = typeof patch.title === 'string' ? patch.title.trim() : ''
    if (!title || title.length > MAX_NAME) throw new Model('INVALID_TASK', 'Task title must be 1–120 characters')
    task.title = title
  }
  if (patch.description !== undefined) {
    if (typeof patch.description !== 'string') throw new Model('INVALID_TASK', 'description must be a string')
    task.description = patch.description.trim().slice(0, MAX_TEXT)
  }
  return { store, task }
}

export function deleteGlobalTask(store, id) {
  const task = findGlobalTask(store, id)
  if (!task) throw new Model('UNKNOWN_TASK', `Global task ${id} does not exist`)
  const open = findSession(store, store.openSessionId)
  if (open && open.taskId === id) {
    throw new Model('SESSION_OPEN', 'Stop the running timer before deleting this task', { session: open })
  }
  const sessions = store.sessions.filter((s) => s.taskId === id)
  const minutes = sessions.reduce((acc, s) => acc + (s.durationMin || 0), 0)
  store.globalTasks = store.globalTasks.filter((t) => t.id !== id)
  store.sessions = store.sessions.filter((s) => s.taskId !== id)
  return { store, ok: true, deleted: { sessions: sessions.length, minutes } }
}

export function deleteTask(store, id) {
  const task = findTask(store, id)
  if (!task) throw new Model('UNKNOWN_TASK', `Task ${id} does not exist`)
  const open = findSession(store, store.openSessionId)
  if (open && open.taskId === id) {
    throw new Model('SESSION_OPEN', 'Stop the running timer before deleting this task', { session: open })
  }
  const sessions = store.sessions.filter((s) => s.taskId === id)
  const minutes = sessions.reduce((acc, s) => acc + (s.durationMin || 0), 0)
  store.tasks = store.tasks.filter((t) => t.id !== id)
  store.sessions = store.sessions.filter((s) => s.taskId !== id)
  return { store, ok: true, deleted: { sessions: sessions.length, minutes } }
}

// ----------------------------------------------------------------- sessions

export function startSession(store, payload, now = new Date()) {
  if (store.openSessionId) {
    const open = findSession(store, store.openSessionId)
    if (open) throw new Model('SESSION_OPEN', 'A timer is already running — stop it first', { session: open })
    store.openSessionId = null // self-heal: dangling pointer
  }
  const { projectId, taskId } = payload ?? {}
  if (!findProject(store, projectId)) throw new Model('UNKNOWN_PROJECT', `Project ${projectId} does not exist`)
  assertTaskBelongsToProject(store, projectId, taskId)
  const start = isoStamp(now instanceof Date ? now : new Date(now))
  const session = {
    id: randomUUID(),
    projectId,
    taskId,
    start,
    end: null,
    durationMin: 0,
    note: typeof payload?.note === 'string' ? payload.note.trim().slice(0, MAX_TEXT) : '',
    date: sessionDate(start),
  }
  store.sessions.push(session)
  store.openSessionId = session.id
  return { store, session }
}

export function stopSession(store, payload, now = new Date()) {
  const id = payload?.id ?? store.openSessionId
  if (!id || id !== store.openSessionId) throw new Model('INVALID_SESSION', 'There is no running timer to stop')
  const session = findSession(store, id)
  if (!session) {
    store.openSessionId = null
    throw new Model('UNKNOWN_SESSION', `Session ${id} does not exist`)
  }
  const end = isoStamp(now instanceof Date ? now : new Date(now))
  session.end = end
  session.durationMin = minutesBetween(session.start, end)
  if (typeof payload?.note === 'string' && payload.note.trim()) {
    const extra = payload.note.trim().slice(0, MAX_TEXT)
    session.note = session.note ? `${session.note}\n${extra}` : extra
  }
  store.openSessionId = null
  return { store, session }
}

/** Calendar-valid YYYY-MM-DD (round-trips through UTC). */
function isRealDate(dateStr) {
  if (typeof dateStr !== 'string' || !DATE_RE.test(dateStr)) return false
  const [y, m, d] = dateStr.split('-').map(Number)
  const t = Date.UTC(y, m - 1, d)
  if (Number.isNaN(t)) return false
  const dt = new Date(t)
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
}

/** The offset suffix (±HH:MM) of the current server clock — stamps manual entries with it. */
function currentOffset() {
  return offsetOf(isoStamp(new Date()))
}

export function addManualSession(store, payload) {
  const { projectId, taskId, date, start, end, durationMin } = payload ?? {}
  if (!findProject(store, projectId)) throw new Model('UNKNOWN_PROJECT', `Project ${projectId} does not exist`)
  assertTaskBelongsToProject(store, projectId, taskId)
  if (!isRealDate(date)) throw new Model('INVALID_RANGE', 'date must be a real calendar date YYYY-MM-DD')
  if (start === undefined && end === undefined && durationMin !== undefined) {
    // Quick-log mode: a bare duration for a day (no clock times tracked).
    if (!Number.isInteger(durationMin) || durationMin < 1 || durationMin > 1440) {
      throw new Model('INVALID_RANGE', 'durationMin must be an integer between 1 and 1440')
    }
    const offset = currentOffset()
    const anchor = `${date}T00:00:00${offset}`
    const session = {
      id: randomUUID(),
      projectId,
      taskId,
      start: anchor,
      end: anchor,
      durationMin,
      note: typeof payload?.note === 'string' ? payload.note.trim().slice(0, MAX_TEXT) : '',
      date,
      quick: true,
    }
    store.sessions.push(session)
    return { store, session }
  }
  if (typeof start !== 'string' || !CLOCK_RE.test(start)) throw new Model('INVALID_RANGE', 'start must be a clock string HH:MM')
  if (typeof end !== 'string' || !CLOCK_RE.test(end)) throw new Model('INVALID_RANGE', 'end must be a clock string HH:MM')
  if (end <= start) {
    throw new Model('INVALID_RANGE', 'end must be after start — sessions cannot cross midnight (same-day rule): split them into two entries')
  }
  const offset = currentOffset()
  const startIso = `${date}T${start}:00${offset}`
  const endIso = `${date}T${end}:00${offset}`
  const session = {
    id: randomUUID(),
    projectId,
    taskId,
    start: startIso,
    end: endIso,
    durationMin: minutesBetween(startIso, endIso),
    note: typeof payload?.note === 'string' ? payload.note.trim().slice(0, MAX_TEXT) : '',
    date,
  }
  store.sessions.push(session)
  return { store, session }
}

/**
 * Edit a CLOSED session (project/task refs, date, start, end, note).
 * The open session accepts note-only edits (rejects range edits with SESSION_OPEN).
 */
export function updateSession(store, id, patch) {
  const session = findSession(store, id)
  if (!session) throw new Model('UNKNOWN_SESSION', `Session ${id} does not exist`)
  const isOpen = store.openSessionId === id
  const keys = Object.keys(patch ?? {})
  const allowed = isOpen ? ['note'] : ['projectId', 'taskId', 'date', 'start', 'end', 'durationMin', 'note']
  for (const key of keys) {
    if (!allowed.includes(key)) {
      if (isOpen && ['date', 'start', 'end'].includes(key)) {
        throw new Model('SESSION_OPEN', 'Stop the running timer before editing its time range')
      }
      throw new Model('INVALID_SESSION', `unknown session field "${key}"`)
    }
  }
  if (!isOpen && (patch.projectId !== undefined || patch.taskId !== undefined)) {
    const projectId = patch.projectId ?? session.projectId
    if (!findProject(store, projectId)) throw new Model('UNKNOWN_PROJECT', `Project ${projectId} does not exist`)
    assertTaskBelongsToProject(store, projectId, patch.taskId ?? session.taskId)
    session.projectId = projectId
    session.taskId = patch.taskId ?? session.taskId
  }
  if (!isOpen && (patch.date !== undefined || patch.start !== undefined || patch.end !== undefined)) {
    const date = patch.date ?? session.date
    const start = patch.start ?? hhmmOf(session.start)
    const end = patch.end ?? hhmmOf(session.end)
    if (!isRealDate(date)) throw new Model('INVALID_RANGE', 'date must be a real calendar date YYYY-MM-DD')
    if (typeof start !== 'string' || !CLOCK_RE.test(start)) throw new Model('INVALID_RANGE', 'start must be a clock string HH:MM')
    if (typeof end !== 'string' || !CLOCK_RE.test(end)) throw new Model('INVALID_RANGE', 'end must be a clock string HH:MM')
    if (end <= start) {
      throw new Model('INVALID_RANGE', 'end must be after start — sessions cannot cross midnight (same-day rule): split them into two entries')
    }
    const offset = offsetOf(session.start)
    session.date = date
    session.start = stampFromParts(date, start, offset)
    session.end = stampFromParts(date, end, offset)
    session.durationMin = minutesBetween(session.start, session.end)
  }
  if (patch.durationMin !== undefined && patch.start === undefined && patch.end === undefined && patch.date === undefined) {
    if (isOpen) throw new Model('SESSION_OPEN', 'Stop the running timer before editing its duration')
    if (!Number.isInteger(patch.durationMin) || patch.durationMin < 1 || patch.durationMin > 1440) {
      throw new Model('INVALID_RANGE', 'durationMin must be an integer between 1 and 1440')
    }
    session.durationMin = patch.durationMin
    session.end = isoStamp(new Date(Date.parse(session.start) + patch.durationMin * 60000))
    session.quick = true
  }
  if (patch.note !== undefined) {
    if (typeof patch.note !== 'string') throw new Model('INVALID_SESSION', 'note must be a string')
    session.note = patch.note.trim().slice(0, MAX_TEXT)
  }
  return { store, session }
}

/** HH:MM from a full stamp (display editing contract). */
function hhmmOf(iso) {
  const m = /^\d{4}-\d{2}-\d{2}T(\d{2}:\d{2})/.exec(iso)
  return m ? m[1] : '00:00'
}

export function deleteSession(store, id) {
  const session = findSession(store, id)
  if (!session) throw new Model('UNKNOWN_SESSION', `Session ${id} does not exist`)
  const isStop = store.openSessionId === id
  store.sessions = store.sessions.filter((s) => s.id !== id)
  if (isStop) store.openSessionId = null
  return { store, ok: true }
}

// ---------------------------------------------------------------- settings

export function updateSettings(store, patch) {
  const { ok, errors } = validateSettings(patch)
  if (!ok) throw new Model('INVALID_SETTINGS', errors.join('; '), { errors })
  const next = { ...store.settings, ...patch }
  store.settings = { ...store.settings, ...next, workDays: Array.isArray(patch.workDays) ? [...patch.workDays] : store.settings.workDays }
  return { store, settings: store.settings }
}

// ------------------------------------------------------------------ reads

export function listSessions(store, { period, ref, projectId, taskId } = {}) {
  const range = resolveRange(period, ref)
  let sessions = store.sessions.filter((s) => s.date >= range.start && s.date <= range.end)
  if (projectId) sessions = sessions.filter((s) => s.projectId === projectId)
  if (taskId) sessions = sessions.filter((s) => s.taskId === taskId)
  const closed = sessions.filter((s) => s.end !== null)
  const open = sessions.filter((s) => s.end === null)
  const ordered = [...closed.sort((a, b) => Date.parse(b.start) - Date.parse(a.start)), ...open]
  const minutes = closed.reduce((acc, s) => acc + (s.durationMin || 0), 0)
  return { sessions: ordered, totals: { minutes, count: ordered.length }, range }
}

export function computeDayTotals(store, date) {
  const byProject = {}
  for (const s of store.sessions) {
    if (s.date !== date) continue
    const bucket = byProject[s.projectId] ?? (byProject[s.projectId] = { minutes: 0 })
    bucket.minutes += s.durationMin || 0
  }
  return { date, byProject }
}
