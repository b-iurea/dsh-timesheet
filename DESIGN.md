# dsh-timesheet — Design v0.1

Date: 2026-12-15 · Status: APPROVED (owner 2026-12-15; first release versioned **v0.1.0**)
Repo folder: `/home/biurea/plugins/timesheet-plugin` · Plugin name: `dsh-timesheet` (npm), bundle id `timesheet`

## 1. Intent & why

The owner consuntivates (timesheets) his working hours today in an Excel file. That is slow to
fill, has no "start now" affordance, and hand-rolling the per-project export is error-prone.
He wants a dedicated DSH plugin: **one screen** where he logs every work activity — starting a
timer when he begins, closing it when he finishes, and adding entries manually after the fact —
with project/task/duration views and a clean per-project CSV export (plus an all-projects export).

The plugin is **standalone**: it deliberately does not integrate with the installed
`@dely0/dsh-personal-workbench` task tree, even though that plugin also models tasks. Rationale
(owner, decided in brainstorm): the workbench is a registry package he does not develop from
this workspace; the timesheet is its own small app replacing the Excel, and keeping the data in
its own store avoids coupling to the workbench's evolving schema.

## 2. Goals

1. **Fast capture**, two modes:
   - **Live**: pick project + task (creating a task inline if new), press **Start** → an open
     session appears with a running elapsed counter; press **Stop** → start/end are stamped
     server-side, duration computed, an optional "note / why" is prompted at Stop.
   - **Manual**: fill project, task (existing), date, start time, end time, note → entry added;
     duration computed from start→end. For the "I forgot to start it" case.
2. **Three views** over the data, in one screen:
   - **Projects** — list of projects: color chip, claim code, availability/day, total consumed in
     the selected period (and today's consumed-vs-availability bar).
   - **Tasks** — tasks of the selected project: title, description, per-task totals, expandable
     session list.
   - **Duration** — the register: every session with date, start, end, duration, note; the
     "when did I do it" answer.
3. **Period filter** on all views: Day / Week (Mon–Sun) / Month (calendar), with prev/next
   navigation.
4. **Export** (contract, no externally imposed format):
   - **CSV, one project** for the selected period — columns `Claim,Task,Description,Date,Start,End,Duration_min`
     (no Project column; the file is the project). Filename `timesheet_<Project>_YYYY-MM.csv`.
   - **XLSX, all projects** for the selected period — one worksheet per project (rows without a
     Project column) + a `Summary` sheet (Project, Claim, availability %/day, days worked,
     total minutes, avg/day). Filename `timesheet_YYYY-MM.xlsx`.
5. **Notifications** (browser): within a configurable **work window** (start/end hours) and
   selected **workdays**, every **interval** minutes: if no timer is running → "Start a task?
   Or log what you just finished"; if a timer runs → status tick (project/task, elapsed,
   availability progress), toggleable. Master on/off. Settings persisted by the host.
6. **Settings**: work window (default 09:00–17:30), workdays (default Mon–Fri), reminder
   interval (default 30 min), status-tick on/off (default on), standard day length (default
   480 min) — the denominator for claim availability.
7. **Edit/delete** any logged entry (typo correction), via a prefilled form with revalidation.

## 3. Non-goals (v1)

- No integration with the workbench plugin, its DB, or task trees (neither read nor write).
- No money, rates, budgets-as-currency. Time and claim availability % only. (Owner did not
  object to this assumption — it is recorded as such.)
- No multiple concurrent timers. One open session at a time; starting while one is open asks to
  close the current one first (the project switch becomes a natural Stop+Start).
- No per-weekday custom work windows (one window applies to all selected workdays; owner-accepted).
- No recurring tasks/templates, no pomodoro features, no auto-detection of activity from AI
  sessions, no team sharing / multi-user sync, no mobile/PWA.
- No server-side OS notifications (browser Notification API only, section 8).
- No import of the existing Excel history (owner: v1 starts from zero; the Excel archive stays
  in the drawer).

## 4. Anti-goals

- A capture flow slower than the Excel it replaces (live start must be ≤2 clicks from the panel).
- An analytics suite: totals and the availability bar are enough; no charts v1.
- A timer toy: the register + exports are the deliverable; timers serve the record, not focus
  techniques.

## 5. Constraints

- **Bundle shape**: DSH plugin bundle like `dsh-doc-workflow` / `dsh-graphify`: host half
  `index.js` (injects `tools`/`webServer`-lazy, registers API + state), client half `client.js`
  (right-sidebar tab, React via `window.__ModuleLoader__`, no JSX, component-local `<style>`),
  `package.json` with `dsh.bundle.patch` + `dsh.client`, `cordis.patch.yml`, `icon.svg`, `locale/`.
- **UI language: English** (owner decision). Locale infrastructure exists for later languages.
- **Route registration** uses the known KB pattern: **lazy `ctx.inject(['webServer'], …)` with
  callback** so the bundle activates on hosts without a web server (payload routes only); routes
  served on the loopback web app.
- **Data volume**: personal timesheet (≈thousands of rows/year). JSON file storage is adequate;
  no DB dependency.
- **Node**: host runs the DSH runtime (Node ≥20, v24 on this box); no native deps.
- **Dependencies**: aim zero-npm like doc-workflow. The xlsx writer is hand-rolled: SpreadsheetML
  sheets zipped via `fflate` (small, vendored). CSV is stdlib string building (UTF-8 with BOM,
  comma separator, RFC-4180 quoting).
- **Storage location**: `~/.dsh/timesheet/timesheet.json` (host-side, survives sessions; DSH
  convention `~/.dsh/<plugin>/`). Single writer = host; atomic write (tmp file + rename);
  `version` field for future migrations.
- **Notifications**: fire from the web client while a DSH GUI tab is open (documented limitation,
  owner-accepted). 127.0.0.1 is a secure context, so the Notification API is available; the
  permission prompt appears when the owner enables reminders.
- **Git/release** (owner answered: repo creation + npm publish **are** plan steps, same workflow
  and credentials as dsh-doc-workflow, using the machine's configured gh/npm auth):
  1. `git init` in the folder + GitHub repo **`b-iurea/dsh-timesheet` (public, like the siblings)**
     + `.github` CI workflow copied from dsh-doc-workflow.
  2. Agent ships to the repo: branch + PR; **agent never merges** (workspace AGENTS.md).
  3. After human merge: fast-forward main, annotated tag `v0.1.0` + GitHub Release (AGENTS.md).
  4. **npm publish `dsh-timesheet@0.1.0`** (registry, same account/publish config as the
     sibling bundles) — plan step, executed after the tag.

## 6. Approaches considered (and why A)

| Option | Shape | Tradeoff | Verdict |
|---|---|---|---|
| **A — Sidebar tab + JSON store** | Rich right-sidebar tab (family of the workbench/docflow panels), host API + JSON file | Grid lives at sidebar width (resizable, not full-screen); proven pattern, zero heavy deps | **Chosen** — owner picked it |
| B — Full-screen page route | Standalone app page served on its own route, opened in a browser tab | Best grid real estate; more route plumbing, UI leaves the DSH shell | Rejected v1; the client half is kept separate so the same UI can be promoted to a page later |
| C — Sidebar tab + SQLite | As A, `node:sqlite` storage | Robust queries; extra moving parts and engine constraints | Rejected: JSON covers timesheet volumes; export/filters are trivial in memory |

## 7. Data model (the JSON store)

```jsonc
{
  "version": 1,
  "settings": {
    "workStart": "09:00", "workEnd": "17:30",
    "workDays": [1,2,3,4,5],              // 0=Sun … 6=Sat
    "reminderIntervalMin": 30, "remindersEnabled": true, "statusTickEnabled": true,
    "dayMinutes": 480
  },
  "projects": [
    { "id": "uuid", "name": "Cliente X", "color": "#6128FF",
      "claim": "CLM-2025-017", "availabilityPct": 50,
      "createdAt": "ISO" }
  ],
  "tasks": [
    { "id": "uuid", "projectId": "uuid", "title": "Refactoring API",
      "description": "…", "createdAt": "ISO" }
  ],
  "sessions": [
    { "id": "uuid", "projectId": "uuid", "taskId": "uuid",
      "start": "2026-12-15T09:12:03+01:00",
      "end":   "2026-12-15T10:05:41+01:00",  // null while open
      "durationMin": 54,                      // computed on Stop; rounded to whole minutes
      "note": "why…", "createdAt": "ISO", "updatedAt": "ISO" }
  ],
  "openSessionId": "uuid" | null
}
```

- Tasks live in a flat list keyed by `projectId` (grouping is a UI concern). Task reuse across
  days is first-class (owner: "un task ci lavoro un giorno e lo riprendo giorni dopo").
- **Project archive is NOT in v1** (builder call, from review): the schema has no `archived`
  field; it will come back only together with defined behavior (picker/export/totals filtering).
- **Task delete cascades its sessions** (builder call): the confirm dialog shows task name +
  "N sessions, X h Y m" so billed time is never lost silently. Project delete cascades
  tasks+sessions the same way, with the same count preview.
- **Period attribution = start date** (builder call): Day/Week/Month assign a session entirely
  to the bucket of its start timestamp; a live session crossing midnight bills its full
  elapsed to the start day's bucket. No pro-rating/splitting in v1.
- Claim is **inherited**: the session's claim comes from its project at export time (no copy).
- Timestamps are ISO strings **with** UTC offset (browser Europe/Rome); the host is the source of
  truth for live Start/Stop stamps (survives client refresh). Manual entries store the browser's
  local wall time + offset.
- `durationMin = Math.round((end - start)/60000)`; totals are sums of minutes, displayed `h:mm`.
- IDs via `crypto.randomUUID()`. Deleting a project cascades its tasks+sessions (confirm dialog).

## 8. Components & behavior

### 8.1 Host half (`index.js`)
- `inject` list + **lazy webServer route registration** (KB pattern) under `GET/POST
  /api/timesheet/...`:
  - `GET  /api/timesheet/state` → settings + open session (lightweight poll target)
  - `GET  /api/timesheet/sessions?period=day|week|month&ref=YYYY-MM-DD&projectId=&taskId=` → filtered rows
  - `POST /api/timesheet/sessions/start` {projectId, taskId, note?} · `POST /sessions/stop` {id, note?}
  - `POST /api/timesheet/sessions` (manual) · `PATCH|DELETE /sessions/:id`
  - `POST|PATCH|DELETE /api/timesheet/projects[/:id]` · `POST|PATCH|DELETE /api/timesheet/tasks[/:id]`
  - `GET /api/timesheet/export.csv?projectId&period&ref` · `GET /api/timesheet/export.xlsx?period&ref`
- Registers **no** LLM tool for v1 (the UI is the interface).
- Validation server-side (end > start, references exist, settings ranges); malformed stores
  report a clear error, never silent data loss.
- Persists with atomic write; keeps `openSessionId` so a page reload restores the running timer.

### 8.2 Client half (`client.js`) — the Timesheet tab
Sections, top → bottom (sketch approved by owner):
1. **Timer strip**: project+task pickers, Start; when open: live elapsed (ticks each second),
   Stop button, project color.
2. **Quick add (manual)**: project, task, date, start, end, description; Add.
3. **View bar** `[Projects | Tasks | Duration]` + **period bar** `[Day|Week|Month]` with
   prev/next; totals line for the selection.
4. **Data area**: per-view table (columns per section 2.2; rows editable inline via prefilled
   form, deletable).
5. **Export menu**: CSV (selected project + period), XLSX (all projects + period) — triggers
   downloads through the API routes (anchor `href` with `download`).
6. **Settings drawer**: work window, workdays, interval, toggles, day length; notification
   permission state; "Send test notification".
- React, `window.__ModuleLoader__`, component-local styles, theme-following tokens (doc-workflow
  client conventions). Polls `/state` every few seconds only for timer/tick purposes.

### 8.3 Notification engine (client)
- `setInterval` 60 s; fires when `remindersEnabled` and now ∈ [workStart, workEnd] on a selected
  workday. Tracks `lastNotifyAt` (persisted in localStorage keyed by state) so N-minute spacing
  survives reloads.
- Idle tick → `new Notification("Timesheet", body "Start a task — or log what you just finished.")`
  (click focuses the tab). Running tick → body with project/task/elapsed/availability progress.
- Graceful degradation: no permission → inline banner in the tab saying so + "Enable" button.

### 8.4 Export builder (host)
- CSV: header + rows per section 2.4 rules; UTF-8 BOM; CRLF line endings.
- XLSX: minimal SpreadsheetML (inline strings, 2 columns widths), built with vendored `fflate`;
  Summary sheet computed from the same filter as the grid.
- Availability math: `expectedMin(day) = dayMinutes × availabilityPct / 100`; period expected =
  Σ over workdays in period (for Summary avg/day).

## 9. Error handling & edge cases

- Manual entry with end < start → rejected with inline message (overnight spans: owner v1
  constraint "same day"; message explains).
- Start while one open → confirm closes current (end = now) then starts.
- **No auto-stop of an open timer** (builder call, from review): if the work window ends while a
  timer runs, it keeps running and the real elapsed is preserved (overtime is genuine billed
  time); the status tick just stops firing outside the window. Auto-close at workEnd is not v1.
- Empty store first run → seeded defaults (settings, one sample project? **No** — empty;
  my call).
- Store file missing/corrupt → API returns error state, UI shows recovery hint (file path
  included); no auto-overwrite.
- Clock/TZ: elapsed computed host-side from stamps; UI shows local time.
- Export with zero rows → header-only CSV allowed (owner gets an empty sheet, visible).

## 10. Security/sandbox notes

- All state under `~/.dsh/timesheet/` (host FS, user-owned). No workspace pollution by design;
  data is app state, not project files.
- API routes are on the loopback web server; no auth (same trust as the DSH GUI itself).
- No secrets collected.

## 11. Left to the builder (my calls, marked)

- CSV separator: comma (BOM keeps Excel-friendly). — my call
- Week starts Monday; Month = calendar. — owner-consumable, standard
- Color palette for projects: fixed picker of ~8 theme-safe colors. — my call
- Exact notification strings (English). — my call
- Settings drawer vs tab: drawer (keeps one screen). — my call

## 12. Testing & release (v1)

- `package.json` `scripts.check` (`node --check` host/client), minimal `test/` covering:
  validation rules (start/stop/manual, end<start), period filtering (day/week/month incl.
  month-boundary), CSV column assembly + BOM, availability math, JSON round-trip atomicity.
- e2e smoke on the DSH web GUI (bundle loads, sidebar tab renders, start/stop persists across
  reload, export downloads).
- Release per workspace AGENTS.md, full sequence in §5 (branch + PR → human merge → tag
  `v0.1.0` + GitHub Release → npm publish). CI workflow copied from dsh-doc-workflow.

## Addendum (2026-12-15) — retro-fill UX (multi-row day entry)

User requirement (grilling session, v0.1.0): logging on **past days** must be easy, not only possible.
- Manual entry becomes a **multi-row form** for one date: the shared `Date` field prefills from the day
  currently displayed in Day view (falls back to today in Week/Month).
- `＋ Row` appends a row inheriting the previous row's project and end time (sequential blocks).
- `Save` POSTs rows sequentially; a server rejection reports the failing row (`… (row N)`); success toast
  reports the count and the date; the form closes and the current period refreshes.
- Single-session entry remains the 1-row degenerate case. Same-day rule per row (end > start, no midnight
  crossing) — client mirrors the API's INVALID_RANGE message.
