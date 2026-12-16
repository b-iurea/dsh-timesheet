/**
 * dsh-timesheet — persistence layer.
 *
 * The store is ONE human-readable JSON file (default `~/.dsh/timesheet/timesheet.json`,
 * overridable with the DSH_TIMESHEET_FILE env var for tests). This module owns
 * reading, atomic writing (tmp file + rename), schema defaults/migration and
 * settings validation. Sync node:fs only — the host half is a request/response
 * server, there is no async fs here.
 */
import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs'
import { dirname } from 'node:path'
import { homedir } from 'node:os'

/** Error carrying an API-facing code so lib/api.js can map it to a status. */
export class StoreError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'StoreError'
    this.code = code
  }
}

/** Absolute path of the store file (env override wins; used by index.js and tests). */
export function storeFilePath() {
  return process.env.DSH_TIMESHEET_FILE || `${process.env.HOME || homedir()}/.dsh/timesheet/timesheet.json`
}

/** Shipped settings (Global Constraints). workDays: 0=Sunday … 5=Friday, 6=Saturday. */
export const DEFAULT_SETTINGS = Object.freeze({
  workStart: '09:00',
  workEnd: '17:30',
  workDays: Object.freeze([1, 2, 3, 4, 5]),
  reminderIntervalMin: 30,
  remindersEnabled: true,
  statusTickEnabled: true,
  dayMinutes: 480,
})

/** Fresh v1 skeleton. */
export function defaultStore() {
  return {
    version: 1,
    settings: { ...DEFAULT_SETTINGS, workDays: [...DEFAULT_SETTINGS.workDays] },
    projects: [],
    tasks: [],
    globalTasks: [],
    sessions: [],
    openSessionId: null,
  }
}

const CLOCK_RE = /^([01]\d|2[0-3]):[0-5]\d$/

/**
 * Merge an on-disk object into the v1 shape, filling missing sections
 * (this is also the v0 → v1 migration: a v0 file simply lacks fields).
 */
function normalizeStore(data) {
  const s = defaultStore()
  if (typeof data.version === 'number' && data.version >= 1) s.version = data.version
  if (data.settings && typeof data.settings === 'object' && !Array.isArray(data.settings)) {
    s.settings = { ...s.settings, ...data.settings }
    s.settings.workDays = Array.isArray(data.settings.workDays)
      ? [...data.settings.workDays]
      : [...DEFAULT_SETTINGS.workDays]
  }
  if (Array.isArray(data.projects)) s.projects = data.projects
  if (Array.isArray(data.tasks)) s.tasks = data.tasks
  if (Array.isArray(data.globalTasks)) s.globalTasks = data.globalTasks
  if (Array.isArray(data.sessions)) s.sessions = data.sessions
  s.openSessionId = data.openSessionId ?? null
  return s
}

/**
 * Read the store. A missing file is a fresh v1 store (first run); a file that
 * exists but is not valid JSON throws StoreError(STORE_UNREADABLE) with the
 * path in the message — never silently reset the user's data.
 */
export function loadStore(filePath = storeFilePath()) {
  let raw
  try {
    raw = readFileSync(filePath, 'utf8')
  } catch (err) {
    if (err && err.code === 'ENOENT') return defaultStore()
    throw new StoreError('STORE_UNREADABLE', `Timesheet store at ${filePath} could not be read: ${err.message}`)
  }
  let data
  try {
    data = JSON.parse(raw)
  } catch (err) {
    throw new StoreError('STORE_UNREADABLE', `Timesheet store at ${filePath} is not valid JSON: ${err.message}`)
  }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    throw new StoreError('STORE_UNREADABLE', `Timesheet store at ${filePath} does not contain a JSON object`)
  }
  return normalizeStore(data)
}

/** Persist the store atomically: mkdir -p, write `<path>.tmp-<pid>`, rename over `<path>`. */
export function saveStore(filePath, store) {
  mkdirSync(dirname(filePath), { recursive: true })
  const tmp = `${filePath}.tmp-${process.pid}`
  writeFileSync(tmp, `${JSON.stringify(store, null, 2)}\n`, 'utf8')
  renameSync(tmp, filePath)
}

/**
 * Validate a partial settings patch against the v1 settings schema.
 * @returns {{ok: boolean, errors: string[]}}
 */
export function validateSettings(patch) {
  const errors = []
  if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) {
    return { ok: false, errors: ['settings payload must be a JSON object'] }
  }
  for (const key of Object.keys(patch)) {
    if (!(key in DEFAULT_SETTINGS)) errors.push(`unknown setting "${key}"`)
  }
  const num = (key, min, max) => {
    const v = patch[key]
    if (v === undefined) return
    if (typeof v !== 'number' || !Number.isInteger(v)) errors.push(`${key} must be an integer`)
    else if (v < min || v > max) errors.push(`${key} must be between ${min} and ${max}`)
  }
  const clock = (key) => {
    const v = patch[key]
    if (v === undefined) return
    if (typeof v !== 'string' || !CLOCK_RE.test(v)) errors.push(`${key} must be a 24h clock string HH:MM (00:00–23:59)`)
  }
  const bool = (key) => {
    const v = patch[key]
    if (v === undefined) return
    if (typeof v !== 'boolean') errors.push(`${key} must be a boolean`)
  }
  clock('workStart')
  clock('workEnd')
  bool('remindersEnabled')
  bool('statusTickEnabled')
  num('reminderIntervalMin', 5, 240)
  num('dayMinutes', 60, 1440)
  if (patch.workDays !== undefined) {
    const wd = patch.workDays
    if (!Array.isArray(wd) || wd.length === 0) {
      errors.push('workDays must be a non-empty array of day numbers 0–6')
    } else {
      const seen = new Set()
      for (const d of wd) {
        if (typeof d !== 'number' || !Number.isInteger(d) || d < 0 || d > 6) {
          errors.push('workDays entries must be integers between 0 (Sunday) and 6 (Saturday)')
          break
        }
        if (seen.has(d)) {
          errors.push('workDays must not contain duplicates')
          break
        }
        seen.add(d)
      }
    }
  }
  return { ok: errors.length === 0, errors }
}
