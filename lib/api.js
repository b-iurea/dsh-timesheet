/**
 * dsh-timesheet — REST dispatcher (spec §8.2).
 *
 * `createApi({getStore, saveStore})` returns `{handle(method, pathname, query, body)}`
 * — a PURE function (no node req/res, no fs): index.js adapts it to the webServer
 * route; tests drive it directly with an in-memory store (plan Task 6).
 * Every mutator goes through lib/model.js and saves the store only on success.
 * Envelope: {ok:true, …payload} / {ok:false, error, message, guidance?} + HTTP code.
 */
import * as model from './model.js'
import { resolveRange, workdayCountIn } from './period.js'
import { buildCsv, buildXlsx, summaryRows, CSV_HEADER, aggregateSessionRows } from './export.js'

export const API_ROOT = '/api/timesheet'

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
}

const STATUS_BY_CODE = {
  SESSION_OPEN: 409,
  UNKNOWN_PROJECT: 404,
  UNKNOWN_TASK: 404,
  UNKNOWN_SESSION: 404,
  UNKNOWN_ROUTE: 404,
  INVALID_PROJECT: 400,
  INVALID_TASK: 400,
  INVALID_SESSION: 400,
  INVALID_RANGE: 400,
  INVALID_SETTINGS: 400,
  INVALID_METHOD: 405,
  BAD_REF: 400,
  STORE_UNREADABLE: 500,
}

function envelope(status, code, message, extra = {}) {
  return { status, headers: JSON_HEADERS, body: JSON.stringify({ ok: false, error: code, message, ...extra }) }
}

const q = (query, key) => {
  if (!query) return undefined
  if (typeof query.get === 'function') return query.get(key) ?? undefined
  return query[key]
}

function safeFileName(s) {
  return String(s).replace(/[^\w.-]+/g, '_').slice(0, 60) || 'project'
}

export function createApi({ getStore, saveStore }) {
  /**
   * @param {string} method HTTP method
   * @param {string} pathname full path (must start with API_ROOT)
   * @param {object} query parsed query (URLSearchParams or plain object)
   * @param {object|undefined} body pre-parsed JSON body
   * @returns {Promise<{status:number, headers:object, body:string|Uint8Array, binary?:boolean}>}
   */
  async function handle(method, pathname, query, body) {
    if (typeof pathname !== 'string' || !pathname.startsWith(API_ROOT)) return envelope(404, 'UNKNOWN_ROUTE', 'No such route')
    let sub = pathname.slice(API_ROOT.length)
    if (sub === '') sub = '/'
    if (sub.length > 1 && sub.endsWith('/')) sub = sub.replace(/\/+$/, '')
    const seg = sub.split('/').filter(Boolean)
    const m = String(method).toUpperCase()
    if (seg.length === 0 || seg.length > 3) return envelope(404, 'UNKNOWN_ROUTE', 'No such route')

    let store
    try {
      store = getStore()
    } catch (err) {
      const code = err?.code && STATUS_BY_CODE[err.code] ? err.code : 'STORE_UNREADABLE'
      return envelope(STATUS_BY_CODE[code] ?? 500, code, err?.message ?? 'store unreadable')
    }

    try {
      if (seg[0] === 'state' && seg.length === 1) {
        if (m !== 'GET') return envelope(405, 'INVALID_METHOD', 'GET only')
        const open = store.openSessionId ? store.sessions.find((s) => s.id === store.openSessionId) ?? null : null
        return jsonOk({ settings: store.settings, projects: store.projects, tasks: store.tasks, globalTasks: store.globalTasks ?? [], openSession: open, serverNow: new Date().toISOString() })
      }

      if (seg[0] === 'sessions') {
        if (seg.length === 1) {
          if (m === 'GET') {
            const period = q(query, 'period')
            const ref = q(query, 'ref')
            let range
            try {
              range = resolveRange(period, ref)
            } catch {
              return envelope(400, 'BAD_REF', 'period must be day|week|month and ref YYYY-MM-DD (YYYY-MM for month)')
            }
            const r = model.listSessions(store, {
              period, ref,
              projectId: q(query, 'projectId') || undefined,
              taskId: q(query, 'taskId') || undefined,
            })
            return jsonOk({
              sessions: r.sessions,
              totals: r.totals,
              range: {
                start: range.start, end: range.end, label: range.label,
                prevRef: range.prevRef, nextRef: range.nextRef,
                workdayCount: workdayCountIn(range.start, range.end, store.settings.workDays),
              },
            })
          }
          if (m === 'POST') {
            requireBody(body)
            const r = model.addManualSession(store, body)
            saveStore(store)
            return jsonOk({ session: r.session })
          }
          return envelope(405, 'INVALID_METHOD', 'GET or POST')
        }
        if (seg.length === 2 && seg[1] === 'start') {
          if (m !== 'POST') return envelope(405, 'INVALID_METHOD', 'POST only')
          requireBody(body)
          const r = model.startSession(store, body)
          saveStore(store)
          return jsonOk({ session: r.session })
        }
        if (seg.length === 2 && seg[1] === 'stop') {
          if (m !== 'POST') return envelope(405, 'INVALID_METHOD', 'POST only')
          const r = model.stopSession(store, body ?? {})
          saveStore(store)
          return jsonOk({ session: r.session })
        }
        if (seg.length === 2) {
          const id = seg[1]
          if (m === 'PATCH') {
            requireBody(body)
            const r = model.updateSession(store, id, body)
            saveStore(store)
            return jsonOk({ session: r.session })
          }
          if (m === 'DELETE') {
            model.deleteSession(store, id)
            saveStore(store)
            return jsonOk({})
          }
          return envelope(405, 'INVALID_METHOD', 'PATCH or DELETE')
        }
      }

      if (seg[0] === 'projects') {
        if (seg.length === 1) {
          if (m !== 'POST') return envelope(405, 'INVALID_METHOD', 'POST only')
          requireBody(body)
          const r = model.createProject(store, body)
          saveStore(store)
          return jsonOk({ project: r.project })
        }
        if (seg.length === 2) {
          const id = seg[1]
          if (m === 'PATCH') {
            requireBody(body)
            const r = model.updateProject(store, id, body)
            saveStore(store)
            return jsonOk({ project: r.project })
          }
          if (m === 'DELETE') {
            const r = model.deleteProject(store, id)
            saveStore(store)
            return jsonOk({ ok: true, deleted: r.deleted })
          }
          return envelope(405, 'INVALID_METHOD', 'PATCH or DELETE')
        }
      }

      if (seg[0] === 'tasks') {
        if (seg.length === 1) {
          if (m !== 'POST') return envelope(405, 'INVALID_METHOD', 'POST only')
          requireBody(body)
          const r = model.createTask(store, body)
          saveStore(store)
          return jsonOk({ task: r.task })
        }
        if (seg.length === 2) {
          const id = seg[1]
          if (m === 'PATCH') {
            requireBody(body)
            const r = model.updateTask(store, id, body)
            saveStore(store)
            return jsonOk({ task: r.task })
          }
          if (m === 'DELETE') {
            const r = model.deleteTask(store, id)
            saveStore(store)
            return jsonOk({ ok: true, deleted: r.deleted })
          }
          return envelope(405, 'INVALID_METHOD', 'PATCH or DELETE')
        }
      }

      if (seg[0] === 'global-tasks') {
        if (seg.length === 1) {
          if (m !== 'POST') return envelope(405, 'INVALID_METHOD', 'POST only')
          requireBody(body)
          const r = model.createGlobalTask(store, body)
          saveStore(store)
          return jsonOk({ task: r.task })
        }
        if (seg.length === 2) {
          const id = seg[1]
          if (m === 'PATCH') {
            requireBody(body)
            const r = model.updateGlobalTask(store, id, body)
            saveStore(store)
            return jsonOk({ task: r.task })
          }
          if (m === 'DELETE') {
            const r = model.deleteGlobalTask(store, id)
            saveStore(store)
            return jsonOk({ ok: true, deleted: r.deleted })
          }
          return envelope(405, 'INVALID_METHOD', 'PATCH or DELETE')
        }
      }

      if (seg[0] === 'settings' && seg.length === 1) {
        if (m !== 'PUT') return envelope(405, 'INVALID_METHOD', 'PUT only')
        requireBody(body)
        const r = model.updateSettings(store, body)
        saveStore(store)
        return jsonOk({ settings: r.settings })
      }

      if (seg[0] === 'export.csv' && seg.length === 1) {
        if (m !== 'GET') return envelope(405, 'INVALID_METHOD', 'GET only')
        const projectId = q(query, 'projectId')
        const period = q(query, 'period')
        const ref = q(query, 'ref')
        const project = projectId ? store.projects.find((p) => p.id === projectId) : null
        if (!project) return envelope(400, 'UNKNOWN_PROJECT', 'projectId query parameter is required and must exist')
        let range
        try {
          range = resolveRange(period, ref)
        } catch {
          return envelope(400, 'BAD_REF', 'period must be day|week|month and ref YYYY-MM-DD (YYYY-MM for month)')
        }
        const { sessions } = model.listSessions(store, { period, ref, projectId })
        const taskMap = new Map([...store.tasks, ...(store.globalTasks ?? [])].map((t) => [t.id, t]))
        const rows = aggregateSessionRows(sessions, taskMap).map((r) => [project.claim || '', ...r])
        const filename = `timesheet_${safeFileName(project.name)}_${safeFileName(ref)}.csv`
        return {
          status: 200,
          headers: {
            'content-type': 'text/csv; charset=utf-8',
            'content-disposition': `attachment; filename="${filename}"`,
            'cache-control': 'no-store',
          },
          body: buildCsv(rows),
        }
      }

      if (seg[0] === 'export.xlsx' && seg.length === 1) {
        if (m !== 'GET') return envelope(405, 'INVALID_METHOD', 'GET only')
        const period = q(query, 'period')
        const ref = q(query, 'ref')
        let range
        try {
          range = resolveRange(period, ref)
        } catch {
          return envelope(400, 'BAD_REF', 'period must be day|week|month and ref YYYY-MM-DD (YYYY-MM for month)')
        }
        const sheets = []
        for (const project of [...store.projects].sort((a, b) => a.name.localeCompare(b.name))) {
          const { sessions } = model.listSessions(store, { period, ref, projectId: project.id })
          const closed = sessions.filter((s) => s.end !== null)
          if (closed.length === 0) continue
          const taskMap = new Map([...store.tasks, ...(store.globalTasks ?? [])].map((t) => [t.id, t]))
          const rows = [[...CSV_HEADER]]
          for (const r of aggregateSessionRows(closed, taskMap)) rows.push([project.claim || '', ...r])
          sheets.push({ name: project.name, rows })
        }
        const summary = { name: 'Summary', rows: summaryRows(store, { start: range.start, end: range.end }) }
        const filename = `timesheet_${safeFileName(ref)}.xlsx`
        return {
          status: 200,
          headers: {
            'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'content-disposition': `attachment; filename="${filename}"`,
            'cache-control': 'no-store',
          },
          body: buildXlsx(sheets, summary),
          binary: true,
        }
      }

      return envelope(404, 'UNKNOWN_ROUTE', 'No such route')
    } catch (err) {
      if (err && err.name === 'Model') {
        const status = STATUS_BY_CODE[err.code] ?? 400
        const extra = {}
        if (err.code === 'SESSION_OPEN' && err.session) extra.session = err.session
        if (err.code === 'SESSION_OPEN') extra.guidance = 'Stop the running timer first (Stop in the timer strip), then start the new one.'
        if (Array.isArray(err.errors)) extra.errors = err.errors
        if (err.message) extra.message = err.message
        return { status, headers: JSON_HEADERS, body: JSON.stringify({ ok: false, error: err.code, ...extra }) }
      }
      if (err instanceof TypeError && err.message === 'BAD_REF') return envelope(400, 'BAD_REF', 'period/ref is not a valid day|week|month selection')
      return envelope(500, 'SERVER_ERROR', 'unexpected error handling timesheet request')
    }
  }

  function jsonOk(payload) {
    return { status: 200, headers: JSON_HEADERS, body: JSON.stringify({ ok: true, ...payload }) }
  }

  function requireBody(body) {
    if (body === undefined || body === null || typeof body !== 'object' || Array.isArray(body)) {
      throw new model.Model('INVALID_JSON', 'a JSON object body is required')
    }
  }

  return { handle }
}
