# dsh-timesheet Implementation Plan (v0.1.0)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the `dsh-timesheet` DSH plugin bundle — a one-screen timesheet app (live timer + manual entries, Projects/Tasks/Duration views, Day/Week/Month filter, CSV+XLSX export, browser reminders) replacing the owner's Excel consuntivazione.

**Architecture:** Two-half DSH bundle: Node host (`index.js` + `lib/*.js`) owning a JSON store at `~/.dsh/timesheet/timesheet.json` and a loopback REST API on lazily-injected `webServer` routes; web client (`client.js`) rendering the full UI as a right-sidebar tab that talks to the API via same-origin fetch. The whole design lives in `DESIGN.md` (repo root) — read it before every task.

**Tech Stack:** Node ≥20 (ESM, no TS), `node:test` for tests, single npm dependency `fflate` (xlsx zip), React via host `window.__ModuleLoader__` (ES5 factory, `React.createElement`, no JSX), browser Notification API.

**Spec:** `DESIGN.md` in this repo (`/home/biurea/plugins/timesheet-plugin/DESIGN.md`) — the plan argues from it; executors read both.

## Global Constraints

- npm package name `dsh-timesheet`, version **`0.1.0`**, `"type": "module"`, `"engines": { "node": ">=20" }`, license MIT (same as `dsh-doc-workflow`).
- Bundle shape (copy `../doc-workflow-plugin/package.json:27-38`): `dsh.bundle.patch = "./cordis.patch.yml"`, `dsh.client = { platform: "web", immediately: true, inject: ["@deepseek-ai/dsh-client-ui-sidebar-right", "@deepseek-ai/dsh-client-locale"] }`, `exports` for `.`/`./client`/`./locale/*.json`/`./icon`.
- Zero heavy deps; the only dependency is `fflate@^4.8.2`; xlsx written as minimal SpreadsheetML (inline strings), CSV as stdlib strings (UTF-8 **BOM**, **comma** separator, CRLF, RFC-4180 quoting).
- UI language: **English**, single locale `locale/en.json`.
- Store: `~/.dsh/timesheet/timesheet.json`, `version: 1`, atomic write (tmp + rename); host is the only writer.
- API base path: `/api/timesheet`; register via **lazy** `ctx.inject(['webServer'], host => host.effect(() => …register…, () => …))` — never put `webServer` in a static `export const inject` (KB pattern, mirrors doc-workflow).
- Defaults: workStart `09:00`, workEnd `17:30`, workDays `[1,2,3,4,5]`, reminderIntervalMin `30`, remindersEnabled `true`, statusTickEnabled `true`, dayMinutes `480`.
- `durationMin = Math.round((end - start) / 60000)`; totals sum minutes, displayed `h:mm`; week = Mon–Sun, month = calendar; session attributed to **start** date bucket.
- IDs `crypto.randomUUID()`; timestamps ISO **with offset**.
- API JSON envelope: `{ "ok": true, …payload }` / `{ "ok": false, "error": "<MACHINE_CODE>", "message": "…", "guidance?": "…" }` with HTTP 200/400/404/409.
- Git: all feature work on branches, PRs opened, **agent never merges** (workspace AGENTS.md); initial `main` push only as repo bootstrap.
- v1 exclusions (do not build): workbench integration, money/rates, Excel import, archive, multi-timer, auto-stop, charts, per-weekday windows.

## Review Focus

1. **Missing/corrupt store file** → API returns `ok:false, error:"STORE_UNREADABLE"` with the file path; UI shows a recovery banner; the process never auto-overwrites the file.
2. **Manual entry with end ≤ start, or date/time that is not same-day** → HTTP 400 `INVALID_RANGE`, inline message explaining the same-day rule; nothing saved.
3. **Start while a session is open** → HTTP 409 `SESSION_OPEN` (payload carries the open session); client shows confirm, stops, then starts.
4. **Period boundaries** (month last-day 23:xx, week containing a DST change, Jan → Feb ref arithmetic) → totals bucket by start-date; tests pin the ranges and prev/next refs.
5. **Zero-row export** → header-only CSV (BOM kept); XLSX Summary renders with 0 projects.
6. **Notification permission denied / absent** → inline banner "Notifications blocked — enable in browser", scheduler stops firing, no console loop, "Send test notification" reports the state.
7. **Reload with a live timer** → `GET state` returns `openSession`; client restores the ticker (elapsed computed from the host stamp).
8. **Cascade deletes** → task/project DELETE responses include `{sessions: n, minutes: m}`; UI confirm shows them before calling.

## File Structure

```
timesheet-plugin/
├── package.json            # bundle manifest (v0.1.0, fflate dep, check/test scripts)
├── cordis.patch.yml        # bundle entry (empty-patch style of siblings)
├── index.js                # host entry: injects[], lazy webServer route, mounts api
├── client.js               # sidebar-tab UI (single-file React factory)
├── lib/
│   ├── store.js            # load/save/atomic, defaults, settings validation entry
│   ├── model.js            # CRUD + start/stop/manual + validation + totals math
│   ├── period.js           # day/week/month ranges, prev/next, date helpers
│   ├── export.js           # buildCsv / buildXlsx (+ sheetName sanitize)
│   └── api.js              # route table → handlers, binary headers for export
├── test/
│   ├── store.test.mjs  model.test.mjs  period.test.mjs  export.test.mjs  api.test.mjs
├── .github/workflows/ci.yml  # copied structure from ../doc-workflow-plugin/.github
├── .gitignore              # node_modules, tmp store files
├── LICENSE  README.md  icon.svg  locale/en.json
└── DESIGN.md               # the approved spec (already on disk)
```

API contract (all JSON under `/api/timesheet`):

| Route | Body/Query | Result |
|---|---|---|
| `GET /state` | – | `{settings, projects[], tasks[], openSession|null}` |
| `GET /sessions` | `period=day\|week\|month`, `ref=YYYY-MM-DD\|YYYY-MM`, `projectId?`, `taskId?` | `{sessions[], totals:{minutes,count}, range:{start,end}}` |
| `POST /sessions/start` | `{projectId, taskId, note?}` | session (open) |
| `POST /sessions/stop` | `{id, note?}` | session (closed) |
| `POST /sessions` | `{projectId, taskId, date, start, end, note}` | session |
| `PATCH /sessions/:id` | partial of POST /sessions fields | session |
| `DELETE /sessions/:id` | – | `{}` |
| `POST/PATCH/DELETE /projects[/:id]` | `{name,color,claim,availabilityPct}` | project / `{deleted:{tasks,sessions,minutes}}` |
| `POST/PATCH/DELETE /tasks[/:id]` | `{projectId,title,description}` | task / `{deleted:{sessions,minutes}}` |
| `PUT /settings` | any settings subset | settings (validated) |
| `GET /export.csv` | `projectId` (required), `period`, `ref` | CSV download `timesheet_<Project>_<ref>.csv` |
| `GET /export.xlsx` | `period`, `ref` | XLSX download `timesheet_<ref>.xlsx` |

Store schema v1 — **exactly** as DESIGN.md §7, plus derived `date: "YYYY-MM-DD"` on every session (set/updated on create/PATCH from `start`); Settings keys as in the defaults list.

---

### Task 1: Package scaffold + git/GitHub bootstrap

**Files:**
- Create: `package.json`, `cordis.patch.yml`, `.gitignore`, `LICENSE`, `README.md`, `icon.svg`, `locale/en.json`, `index.js` (placeholder exporting the bundle factory, no routes yet), `client.js` (placeholder rendering "Timesheet — building" tab), `.github/workflows/ci.yml`

**Interfaces:**
- Produces: `package.json` with `scripts.check` (`node --check index.js && node --check client.js`) and `scripts.test` (`node --test test/`); bundle manifest per Global Constraints.
- Consumes: nothing (first task). Reference reads: `../doc-workflow-plugin/{package.json,cordis.patch.yml,.github/workflows/ci.yml,icon.svg}` and its `index.js:2352-2361` route-registration block.

- [ ] **Step 1:** Read `../doc-workflow-plugin/package.json`, `cordis.patch.yml`, `.github/workflows/` and the lazy-webServer registration in its `index.js`; copy the shapes (names/urls updated to `dsh-timesheet` / `b-iurea/dsh-timesheet`).
- [ ] **Step 2:** Write the scaffold files. `package.json`: name `dsh-timesheet`, version `0.1.0`, `dependencies: {"fflate":"^4.8.2"}`, `files: ["index.js","client.js","lib/*.js","cordis.patch.yml","locale/*.json","icon.svg","README.md"]`, `exports` per constraints. `icon.svg`: simple stopwatch-style path (single accent color, sibling style). `README.md`: what it is + dev install (`link:` profile dependency per doc-workflow README) + feature summary.
- [ ] **Step 3:** Run `npm run check` → exit 0.
- [ ] **Step 4:** `git init -b main && git add -A && git commit -m "chore: scaffold dsh-timesheet bundle"`.
- [ ] **Step 5:** Create the public repo and push bootstrap `main`: `gh repo create b-iurea/dsh-timesheet --public --source . --push` (approval-gated). Verify: `gh repo view b-iurea/dsh-timesheet --json name,visibility`.
- [ ] **Step 6:** `git checkout -b feat/timesheet-core`. All later tasks commit on this branch.

### Task 2: Store module (`lib/store.js` + tests)

**Files:**
- Create: `lib/store.js`, `test/store.test.mjs`

**Interfaces:**
- Produces: `defaultStore(): Store`; `loadStore(filePath): Store` (ENOENT → fresh defaults; parse error → throws `StoreError{code:"STORE_UNREADABLE", path}`); `saveStore(filePath, store): void` (mkdir -p, write `path.tmp-$$`, `renameSync`); `validateSettings(patch): {ok:boolean, errors:string[]}` (workStart/workEnd `HH:MM`, workDays ⊆ 0..6 non-empty, reminderIntervalMin int 5..240, dayMinutes int 60..1440, booleans).
- Consumes: nothing (pure fs + validation).

- [ ] **Step 1:** Failing tests in `test/store.test.mjs`: (a) `loadStore` on missing path returns defaults incl. `version:1`, `openSessionId:null`, all seven settings at Global-Constraints values (use `join(tmpdir(), 'ts-'+randomUUID())`); (b) save→load round-trip preserves projects/tasks/sessions; (c) `saveStore` leaves no `.tmp-*` files; (d) corrupt JSON (write `"{oops"`) → throws with `code === "STORE_UNREADABLE"` and `path` in message; (e) `validateSettings`: `{reminderIntervalMin: 2}` and `{reminderIntervalMin: 999}` and `{workStart:"25:00"}` and `{workDays:[]}` → `ok:false`; `{reminderIntervalMin:30, dayMinutes:480}` → `ok:true`.
- [ ] **Step 2:** Run `node --test test/store.test.mjs` → all FAIL (module missing).
- [ ] **Step 3:** Implement the five exports in `lib/store.js` (sync `node:fs`/`node:path`/`node:os` only; export `StoreError` class; defaults from Global Constraints).
- [ ] **Step 4:** Run tests → PASS.
- [ ] **Step 5:** Commit `feat: add store with atomic save, defaults, settings validation`.

### Task 3: Period module (`lib/period.js` + tests)

**Files:**
- Create: `lib/period.js`, `test/period.test.mjs`

**Interfaces:**
- Produces: `resolveRange(period: 'day'|'week'|'month', ref: string): {start:string, end:string, prevRef:string, nextRef:string, label:string}` where start/end are `YYYY-MM-DD` (inclusive); day ref `YYYY-MM-DD`, week ref = its Monday, month ref `YYYY-MM`; `sessionDate(isoWithOffset): string` → `YYYY-MM-DD` of the start stamp; `workdayCountIn(start, end): number` (count of `workDays` between, inclusive).
- Consumes: `settings.workDays` passed in for `workdayCountIn` (plain array arg, not the whole store).

- [ ] **Step 1:** Failing tests: (a) `resolveRange('week','2026-12-15')` → `{start:'2026-12-14', end:'2026-12-20', prevRef:'2026-12-07', nextRef:'2026-12-21'}`; (b) `resolveRange('month','2026-02')` → start `2026-02-01`, end `2026-02-28`; `2024-02` → `2024-02-29` (leap); (c) `resolveRange('day','2026-12-31')` nextRef `2027-01-01`; month `2026-12` nextRef `2027-01`; (d) `sessionDate('2026-12-15T23:59:30+01:00')` → `2026-12-15`; (e) `workdayCountIn('2026-12-14','2026-12-20',[1,2,3,4,5])` → 5; (f) invalid period/ref → throws `TypeError` message `BAD_REF`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement (pure `Date` UTC math on date components — no locale `Date.parse` of `HH:MM` strings; pad helpers).
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: add day/week/month period resolution`.

### Task 4: Domain model (`lib/model.js` + tests)

**Files:**
- Create: `lib/model.js`, `test/model.test.mjs`

**Interfaces:**
- Consumes: `Store` shape (Task 2), `validateSettings`, `sessionDate` (Task 3).
- Produces (all take `(store, payload, now = new Date())` and **mutate+return** `{store, …result}`; `now` injectable for tests):
  - `createProject(store, {name, color, claim, availabilityPct})` → `{project}` (name non-empty trimmed, availabilityPct int 1..100, color `#RRGGBB`)
  - `updateProject(store, id, patch)` / `deleteProject(store, id)` → `{ok, deleted:{tasks:n, sessions:m, minutes:x}}` (cascade)
  - `createTask(store, {projectId, title, description})` / `updateTask` / `deleteTask(store, id)` → `{deleted:{sessions, minutes}}`
  - `startSession(store, {projectId, taskId, note?}, now)` → `{session}` open (end null, `date` = sessionDate(now), durationMin 0); errors `Model{code:'SESSION_OPEN', session}` if open; `UNKNOWN_PROJECT`/`UNKNOWN_TASK`
  - `stopSession(store, {id, note?}, now)` → `{session}` (stamps end ISO, durationMin per Global formula, appends note to open session; clears `openSessionId`)
  - `addManualSession(store, {projectId, taskId, date, start, end, note})` → `{session}` (validate: existing refs, `date` `YYYY-MM-DD`, `start`/`end` `HH:MM`, end > start → else `Model{code:'INVALID_RANGE', message:'…same-day rule…'}`)
  - `updateSession(store, id, patch)` → `{session}` (revalidates incl. end > start; edits closed sessions only)
  - `deleteSession(store, id)`
  - `updateSettings(store, patch)` → `{settings}` (via validateSettings → `Model{code:'INVALID_SETTINGS', errors}`)
  - `listSessions(store, {period, ref, projectId?, taskId?})` → `{sessions, totals:{minutes, count}, range}` (filter: `session.date` ∈ range, sorted start desc)
  - `computeDayTotals(store, date)` → `{byProject: {id: {minutes}}}` (for today's availability bars)
- Consumes above for API. No fs here (pure over the plain object).

- [ ] **Step 1:** Failing tests: happy CRUD chains; `startSession` twice → throws `SESSION_OPEN` with the open session in the error object; `stopSession` computes `durationMin: 54` for 09:12:03 → 10:05:41 same day; `addManualSession` with `start:'11:00', end:'10:00'` → `INVALID_RANGE`; cross-project task → `UNKNOWN_TASK` (task exists in other project); `deleteProject` cascade counts `{tasks:2, sessions:3, minutes:170}`; `deleteTask` cascade; `updateSettings({reminderIntervalMin:2})` → `INVALID_SETTINGS`; `listSessions` week filter excludes a session dated previous Sunday; totals sum correctly with 3 sessions {30,54,90} → `minutes:174`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement in `lib/model.js` (validation first, mutation after; `Model` error class with `code`).
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: add domain model (projects/tasks/sessions, totals, validation)`.

### Task 5: Export builders (`lib/export.js` + tests)

**Files:**
- Create: `lib/export.js`, `test/export.test.mjs`

**Interfaces:**
- Consumes: session rows from `listSessions` (`{tasks,title,description,date,start,end,durationMin,note}`-projected rows — project the task map in api.js).
- Produces: `buildCsv(rows)` → string: BOM `'\uFEFF'`, header `Claim,Task,Description,Date,Start,End,Duration_min`, CRLF, RFC-4180 quoting (quote if `",\n\r`), zero rows → header only; `buildXlsx(sheets: {name, rows: string[][]}[], summary: {name:'Summary', rows})` → `Uint8Array` (SpreadsheetML inline strings, zip via `import { zipSync, strToU8 } from 'fflate'`, `[Content_Types].xml`, `xl/workbook.xml`, one `xl/worksheets/sheetN.xml`, styles omitted); `sheetName(name)` → ≤31 chars, strips `[]:*?/\`; `summaryRows(store, {start,end})` → `[[Project, Claim, AvailabilityPct, DaysWorked, TotalMin, AvgMinPerWorkday]]` using `workdayCountIn`.

- [ ] **Step 1:** Failing tests: (a) `buildCsv` with one row → exact expected string incl. BOM + CRLF; field `Say "hi", ok` gets quoted; (b) `buildCsv([])` === header line only; (c) `sheetName('Pro/ject: [X] *?\/')` has no `[]:*?\/` and length ≤31; (d) `buildXlsx` with 2 sheets: `unzipSync(bytes)` contains `[Content_Types].xml`, `xl/workbook.xml` (2 sheets registered + Summary), sheet XML contains header cell text; sheet count matches; (e) `summaryRows`: project with sessions {120,180} on 2 days, availabilityPct 50, dayMinutes 480 → TotalMin 300, DaysWorked 2, AvgMinPerWorkday 150.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement; escape XML (`&<>"'`).
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: add CSV + minimal XLSX export builders`.

### Task 6: HTTP API (`lib/api.js` + `index.js` wiring + tests)

**Files:**
- Create: `lib/api.js`, `test/api.test.mjs`; Modify: `index.js` (replace Task-1 placeholder: bundle factory, lazy webServer registration at `/api/timesheet` mirroring doc-workflow, storage path `join(os.homedir(), '.dsh', 'timesheet', 'timesheet.json')`).

**Interfaces:**
- Consumes: Task 2–5 modules.
- Produces: `handleApi(method, pathname, query, bodyJson): Promise<{status:number, headers:{...}, body:Uint8Array|string, binary?:boolean}>` — pure dispatcher (no node req/res), routes per the API-contract table (CSV/XLSX set `Content-Type` + `Content-Disposition` `attachment; filename=…` per Global naming); `index.js` default-exports the cordis-style plugin factory registering the route with the **lazy** pattern and answering OPTIONS/CORS same-origin (404 unknown paths under prefix).

- [ ] **Step 1:** Failing tests (in-memory store fixture passed to `handleApi` via injected `getStore/saveStore` for test isolation): (a) `GET state` on fresh store → 200 with defaults; (b) `POST sessions/start` unknown project → 400 `UNKNOWN_PROJECT`; (c) `POST sessions` manual valid → 200 session incl. `date`; end<start → 400 `INVALID_RANGE`; (d) `POST sessions/start` when open → **409** `SESSION_OPEN` payload; then stop → 200 closed with `durationMin`; (e) `GET export.csv?projectId&period=month&ref=2026-12` → body starts with BOM, header line exact, `Content-Disposition` filename `timesheet_<Project>_2026-12.csv`; (f) `GET export.xlsx?period=month&ref=2026-12` with zero sessions → 200, magic bytes `PK`; (g) `PUT settings` invalid → 400 `INVALID_SETTINGS`; (h) `DELETE /tasks/:id` → 200 with cascade counts; (i) unknown path → 404 envelope.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement `lib/api.js` router (method+path match, JSON parse with limit, 400 on bad JSON) and `index.js` (lazy register; writeHead/end writing `body`, `binary` → Buffer).
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: add REST api with lazy webServer route registration`.

### Task 7: Client — shell, read views, polling (`client.js`)

**Files:**
- Modify: `client.js` (real UI replaces placeholder)

**Interfaces:**
- Consumes: `GET /api/timesheet/state` + `GET /sessions` shapes (API table); sidebar-right registration via the same `props`/host API doc-workflow's client uses for tab registration; fetch for data.
- Produces: tab **"Timesheet"** with sections per DESIGN §8.2: header (brand + gear), **Timer strip** (project picker, task picker, live elapsed `h:mm:ss` ticking each second when `openSession`, Stop button opening note-prompt popover), **View bar** `[Projects|Tasks|Duration]`, **Period bar** `[Day|Week|Month]` + prev/next + label from `range`, data area (Projects rows; Tasks-of-selected-project rows with expand chevron → its sessions; Duration register incl. `Claim` column; per-view totals line), export menu button (CSV needs selected project context: opens picker when view≠Projects), empty states.
- Revalidate/refresh: every poll refetches state (5 s) + current sessions list; all fetch code lives in a small `api()` helper (base `/api/timesheet`, JSON, error envelope handling → toast banner).

- [ ] **Step 1:** Build the shell: tab registration, header, view/period bars with active segment state (`useState`), data-area switch rendering the three read-only tables from fetched payload (empty-state rows first).
- [ ] **Step 2:** Implement `api()` helper + `state`/`sessions` polling (5 s interval, cleared on unmount); render `range.label`; prev/next buttons set period ref via `prevRef`/`nextRef`.
- [ ] **Step 3:** Implement the live elapsed ticker: when `openSession`, compute `now - start` each second (`setInterval` 1 s, cleanup), display `h:mm:ss`, Stop button.
- [ ] **Step 4:** `npm run check`; start the bundle in dev (`link:` in a scratch profile or `plugin_manager install_bundle` — doc-workflow README flow), open `http://127.0.0.1:3080`, verify the tab renders, seed via `curl POST /api/timesheet/projects` + manual `POST /sessions`, confirm all three views + totals + period nav.
- [ ] **Step 5:** Commit `feat: client shell with projects/tasks/duration views, period filter, live timer display`.

### Task 8: Client — write flows, settings, export

**Files:**
- Modify: `client.js`

**Interfaces:**
- Consumes: Task 6 routes (start/stop/sessions CRUD incl. PATCH, projects/tasks CRUD, settings PUT, export GETs).
- Produces: **Quick-add manual form** (collapsible section): project select, task select (filtered by project), date, `HH:MM` start/end, description, Add → toast, list refresh; **Start flow**: pick project+task (inline "＋ New task" popover with title+description creating via `POST /tasks` then selecting it), Start; if `SESSION_OPEN` → confirm modal "Stop <task> (Xm) first?" → stop(+note) → start; **Stop** prompt for optional note (inline popover); **row actions**: edit (form prefill incl. re-showing `date/start/end` from ISO), delete (confirm w/ duration); **project/task managers**: add-project form (name, color picker of 8 fixed swatches, claim, availabilityPct), edit/delete (confirm shows `deleted.sessions/minutes`); **Settings drawer**: window start/end, workdays checkboxes, interval, toggles, dayMinutes, Save (`PUT settings`), notification permission state row + "Send test notification" button; **Export buttons** → anchors to export routes (browser download).
- Validation client-side mirrors API codes (`INVALID_RANGE` → inline red text; server stays authority).

- [ ] **Step 1:** Implement quick-add + start/stop flows incl. `SESSION_OPEN` confirm and inline task creation. `npm run check`; verify in GUI: start → 60 s → stop-with-note appears in Duration; manual 10:00→11:30 row shows 1h30m; start-during-open triggers confirm.
- [ ] **Step 2:** Implement edit/delete row actions + project/task manager forms + settings drawer + export anchors.
- [ ] **Step 3:** Verify in GUI: edit changes totals; delete cascades confirm counts show; CSV download opens in Excel with BOM-correct header; xlsx has one sheet per project + Summary; settings save persists after reload.
- [ ] **Step 4:** Commit `feat: client write flows, settings drawer, export triggers`.

### Task 9: Client — notification scheduler

**Files:**
- Modify: `client.js`

**Interfaces:**
- Consumes: `settings` (from state), `openSession`.
- Produces: scheduler: 60-s `setInterval` (cleanup unmount); fires `Notification` when `remindersEnabled` && today ∈ workDays && clock ∈ [workStart, workEnd]; spacing via `reminderIntervalMin` with `lastFiredAt` in `localStorage['ts.notif.lastFired']`; **idle** tick body: `Start a task? — or log what you just finished.`; **running** tick (if `statusTickEnabled`): body `In progress: <Project>/<Task> · <elapsed> · <X of Y min today>`; on click → `window.focus()`; permission flow: "Enable notifications" button in settings (requests permission, updates state row); `denied` → banner "Notifications blocked — enable in browser"; no timer firing while tab hidden (gate on `document.visibilityState`) with same-visibility semantics.

- [ ] **Step 1:** Implement scheduler + permission flow + test-notification button.
- [ ] **Step 2:** `npm run check`; GUI test: set interval to minimum 5, window spanning now → notification appears; toggle reminders off → stops; start a timer → idle ticks replaced by status ticks.
- [ ] **Step 3:** Commit `feat: browser reminder scheduler (work window, interval, status tick)`.

### Task 10: Polish, docs, PR

**Files:**
- Modify: `README.md` (screenshots section, install/update notes), `locale/en.json` (ensure every UI string used), final `DESIGN.md` typo pass if any.

- [ ] **Step 1:** Run `npm run check && npm test` → green. `node --test test/` full suite.
- [ ] **Step 2:** README: features (live/manual capture, 3 views, period filter, CSV/XLSX, reminders), install via bundle (`link:` dev flow + `plugin_manager install_bundle`), storage file location, browser-notification permission note.
- [ ] **Step 3:** Commit; `git push -u origin feat/timesheet-core`; `gh pr create --title "v0.1.0 — dsh-timesheet: one-screen timesheet (timer, views, CSV/XLSX, reminders)" --body "<summary: goals, views, export, notifications, test suite count>"`.
- [ ] **Step 4:** Report PR link and **STOP** — CI must be green; merge is the human's (AGENTS.md). After they merge: fast-forward `main`, annotate+push `v0.1.0` with release-name message, `gh release create v0.1.0 --title "v0.1.0 — dsh-timesheet …" --notes …`, `npm publish`, prune local branch (AGENTS.md release rule; publish only after tag).

---

Out of this plan (recorded, owner-ruled): Excel import, workbench integration, rates/money, archive, auto-stop, charts, B/C UI variants — see DESIGN.md §3.
