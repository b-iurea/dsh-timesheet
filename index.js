/**
 * dsh-timesheet — host half (bundle entry, cordis plugin).
 *
 * Registers the REST API under the ONE prefix route `/api/timesheet` (the
 * webServer routes on {kind:'exact'|'prefix', path, handler}; the dispatcher
 * in lib/api.js implements every method under it). webServer is an OPTIONAL
 * host service → lazy ctx.inject, never a static inject entry (KB a037ca73,
 * mirrors dsh-doc-workflow). The store is a single JSON file
 * (`~/.dsh/timesheet/timesheet.json`, DSH_TIMESHEET_FILE overrides).
 */
import { API_ROOT, createApi } from './lib/api.js'
import { loadStore, saveStore, storeFilePath } from './lib/store.js'

export const inject = []

// Exported for the http e2e harness (test/http.test.mjs); cordis uses
// {inject, apply} only.
export { makeRequestHandler }

/** Loopback trust fence: request must come from this machine AND carry a
 *  same-origin Host/Origin (same semantics as dsh-doc-workflow's routes). */
function isLoopbackRequest(req) {
  const address = req.socket && req.socket.remoteAddress
  if (address !== '127.0.0.1' && address !== '::1' && address !== '::ffff:127.0.0.1') return false
  const host = req.headers && req.headers.host
  if (typeof host !== 'string') return false
  let url
  try {
    url = new URL(`http://${host}`)
  } catch {
    return false
  }
  if (url.hostname !== '127.0.0.1' && url.hostname !== 'localhost' && url.hostname !== '[::1]') return false
  if (req.headers['sec-fetch-site'] === 'cross-site') return false
  const origin = req.headers.origin
  if (origin === undefined) return true
  try {
    return new URL(origin).host === url.host
  } catch {
    return false
  }
}

/** Read a JSON body with a size limit; tagged result distinguishes absent vs invalid. */
async function readJsonBody(req, maxBytes = 256 * 1024) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > maxBytes) return { ok: false, error: 'body too large' }
    chunks.push(chunk)
  }
  if (chunks.length === 0) return { ok: true, value: undefined }
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return { ok: false, error: 'body must be a JSON object' }
    return { ok: true, value: parsed }
  } catch {
    return { ok: false, error: 'body is not valid JSON' }
  }
}

function makeRequestHandler(api) {
  return async (req, res) => {
    try {
      if (!isLoopbackRequest(req)) {
        res.writeHead(403, { 'content-type': 'application/json; charset=utf-8', 'x-content-type-options': 'nosniff' })
        res.end(JSON.stringify({ ok: false, error: 'FORBIDDEN', message: 'timesheet API accepts loopback requests only' }))
        return
      }
      const method = String(req.method ?? 'GET').toUpperCase()
      if (method === 'OPTIONS') {
        // same-origin API; a preflight is answered so a future dev proxy on this
        // port can work — Access-Control-Allow-Origin echoes nothing (no * needed).
        res.writeHead(204, { 'access-control-allow-methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS', 'access-control-allow-headers': 'content-type' })
        res.end()
        return
      }
      let url
      try {
        url = new URL(req.url ?? '/', 'http://127.0.0.1')
      } catch {
        res.writeHead(400, { 'content-type': 'application/json; charset=utf-8' })
        res.end(JSON.stringify({ ok: false, error: 'INVALID_URL', message: 'malformed request URL' }))
        return
      }
      let body
      if (method === 'POST' || method === 'PATCH' || method === 'PUT') {
        const parsed = await readJsonBody(req)
        if (!parsed.ok) {
          res.writeHead(400, { 'content-type': 'application/json; charset=utf-8', 'x-content-type-options': 'nosniff' })
          res.end(JSON.stringify({ ok: false, error: 'INVALID_JSON', message: parsed.error }))
          return
        }
        body = parsed.value
      }
      const result = await api.handle(method, url.pathname, url.searchParams, body)
      res.writeHead(result.status, result.headers)
      if (result.binary) res.end(Buffer.from(result.body))
      else res.end(result.body)
    } catch {
      res.writeHead(500, { 'content-type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify({ ok: false, error: 'SERVER_ERROR', message: 'unexpected error' }))
    }
  }
}

export function apply(ctx) {
  return ctx.effect(() => {
    const filePath = storeFilePath()
    const api = createApi({ getStore: () => loadStore(filePath), saveStore: (s) => saveStore(filePath, s) })
    // webServer is optional (CLI harnesses may omit it) — lazy inject.
    if (typeof ctx.inject === 'function') {
      ctx.inject(['webServer'], (host) => {
        host.effect(() => {
          const offRoute = host.webServer.register({
            kind: 'prefix',
            path: API_ROOT,
            handler: makeRequestHandler(api),
          })
          return () => { offRoute() }
        }, 'timesheet: REST api at /api/timesheet')
      })
    }
    return () => {}
  })
}
