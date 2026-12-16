/**
 * dsh-timesheet — export builders (spec §8.4).
 *
 * buildCsv: UTF-8 BOM + comma + CRLF + RFC-4180 quoting → Excel-safe,
 * one CSV per project (no Project column; the filename carries the project).
 * buildXlsx: hand-rolled minimal SpreadsheetML (inline strings + numbers),
 * zipped with flate — one sheet per project + a Summary sheet.
 * "styles omitted": Excel renders the default format; the format menu can
 * be applied by the user, cells stay valid OOXML.
 */
import { zipSync, strToU8 } from 'fflate'

export const CSV_HEADER = ['Claim', 'Task', 'Description', 'Date', 'Hours']

/** Round to 2 decimals (hours keep cents-of-hour precision, Excel-friendly). */
export function round2(x) {
  return Math.round((x + Number.EPSILON) * 100) / 100
}

/**
 * Aggregate sessions into report rows: one row per (date, task) — multiple
 * sessions on the same task the same day sum up; tasks stay separate rows.
 * No clock times anywhere (durations are clock-agnostic). Rows are [Task,
 * Description, Date, Hours] — the Claim column is prepended by the caller.
 * @param sessions closed sessions; @param taskMap Map(taskId → task|null)
 */
export function aggregateSessionRows(sessions, taskMap) {
  const map = new Map()
  for (const s of sessions) {
    if (s.end === null) continue
    const task = taskMap.get(s.taskId) ?? null
    const key = s.date + '|' + (task ? task.title : '(deleted task)')
    let row = map.get(key)
    if (!row) {
      row = { task: task ? task.title : '(deleted task)', description: task ? task.description ?? '' : '', date: s.date, minutes: 0 }
      map.set(key, row)
    }
    row.minutes += s.durationMin || 0
  }
  const rows = [...map.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.task.localeCompare(b.task)))
  return rows.map((r) => [r.task, r.description, r.date, round2(r.minutes / 60)])
}

function csvCell(value) {
  const s = value === null || value === undefined ? '' : String(value)
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** rows: (string|number)[][] — first row is the header. */
export function buildCsv(rows) {
  const lines = [CSV_HEADER.map(csvCell).join(',')]
  for (const row of rows) lines.push(row.map(csvCell).join(','))
  return `\uFEFF${lines.join('\r\n')}\r\n`
}

/** Excel sheet names forbid []:*?/\ and cap at 31 chars. */
export function sheetName(name) {
  const stripped = String(name ?? '').replace(/[[\]:*?/\\]/g, '').replace(/\s+/g, ' ').trim()
  return stripped.slice(0, 31) || 'Sheet'
}

/** 0-based column index → A1 letters. */
function colName(i) {
  let n = i + 1
  let s = ''
  while (n > 0) {
    const r = (n - 1) % 26
    s = String.fromCharCode(65 + r) + s
    n = Math.floor((n - 1) / 26)
  }
  return s
}

function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function sheetXml(rows) {
  const body = rows.map((row, ri) => {
    const cells = row.map((value, ci) => {
      const ref = `${colName(ci)}${ri + 1}`
      if (typeof value === 'number' && Number.isFinite(value)) return `<c r="${ref}"><v>${value}</v></c>`
      const text = value === null || value === undefined ? '' : String(value)
      return text === ''
        ? `<c r="${ref}"/>`
        : `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${esc(text)}</t></is></c>`
    }).join('')
    return `<row r="${ri + 1}">${cells}</row>`
  }).join('')
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`
    + `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${body}</sheetData></worksheet>`
}

/**
 * sheets: {name, rows}[] (project sheets) — `summary` ({name:'Summary', rows}) is appended.
 * @returns Uint8Array of the .xlsx zip bytes
 */
export function buildXlsx(sheets, summary) {
  const all = summary ? [...sheets, summary] : [...sheets]
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`
    + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">`
    + `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>`
    + `<Default Extension="xml" ContentType="application/xml"/>`
    + `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>`
    + all.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')
    + `</Types>`
  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`
    + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
    + `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>`
    + `</Relationships>`
  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`
    + `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>`
    + all.map((sh, i) => `<sheet name="${esc(sheetName(sh.name))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')
    + `</sheets></workbook>`
  const workbookRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`
    + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
    + all.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')
    + `</Relationships>`
  const entries = {
    '[Content_Types].xml': strToU8(contentTypes),
    '_rels/.rels': strToU8(rootRels),
    'xl/workbook.xml': strToU8(workbook),
    'xl/_rels/workbook.xml.rels': strToU8(workbookRels),
  }
  all.forEach((sh, i) => { entries[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(sheetXml(sh.rows)) })
  return zipSync(entries, { level: 6 })
}

/**
 * Summary rows for [start,end]: one row per project (zero rows included).
 * DaysWorked = distinct session dates in range; AvgMinPerWorkday = TotalMin / DaysWorked.
 */
export function summaryRows(store, { start, end }) {
  const rows = [['Project', 'Claim', 'AvailabilityPct', 'DaysWorked', 'TotalHours', 'AvgHoursPerWorkday']]
  const projects = [...store.projects].sort((a, b) => a.name.localeCompare(b.name))
  for (const project of projects) {
    const sessions = store.sessions.filter((s) => s.projectId === project.id && s.date >= start && s.date <= end && s.end !== null)
    const daySet = new Set(sessions.map((s) => s.date))
    const totalMin = sessions.reduce((acc, s) => acc + (s.durationMin || 0), 0)
    const days = daySet.size
    rows.push([project.name, project.claim || '', project.availabilityPct, days,
      round2(totalMin / 60), days ? round2(totalMin / 60 / days) : 0])
  }
  return rows
}
