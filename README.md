# dsh-timesheet

One-screen [DeepSeek Harness](https://deepseek-harness.github.io/deepseek-harness/) plugin that replaces the
Excel timesheet: capture work time **live** (start/stop timer) or **manually** (fill in what/when/why), browse
it through **Projects / Tasks / Duration** views with a **Day/Week/Month** filter, export **CSV per project**
or a **multi-sheet XLSX** (one sheet per project + Summary), and get **browser reminders** to log inside your
work window.

Bundle id `timesheet` · UI language: English · Data: `~/.dsh/timesheet/timesheet.json` (single JSON file, yours).

## Install (dev)

Add as a profile bundle, same as the sibling plugins: in a DSH profile `package.json`
`dependencies: { "@local/dsh-timesheet": "link:/home/biurea/plugins/timesheet-plugin" }` and
`dsh.profile.bundles: [..., "@local/dsh-timesheet"]`, then restart/reload the host.
Or via the plugin manager: `plugin_manager install_bundle <path>`.

## Use

The **Timesheet** tab appears in the right sidebar (next to Docflow/Graphify).

- **Timer strip** — pick a project + task (or create one inline with **＋**), press **▶ Start**. The elapsed
  clock ticks live; **Stop** accepts an optional note. Starting while a timer runs asks to stop it first
  (one open timer at a time — the API answers `409 SESSION_OPEN` with guidance).
- **＋ Add session(s)** — retro-fill finished work for **any day** (the date field is prefilled from the day you
  are viewing in Day view): add N rows in one go — project, task, `HH:MM` start/end, description. Each new row
  inherits the previous row's project and end time, so a whole morning is a few clicks. **End** preset chips
  (`Start: now`, `15m`/`30m`/`1h`/`2h`) fill the times for you. Saved rows show in the
  Duration view, where each is individually editable/deletable. Sessions never cross midnight (same-day rule):
  split a block that spans midnight into two rows.
  A day is a single row per block; blocks crossing midnight must be split (same-day rule).
- **Views** — *Projects* (minutes + availability per project), *Tasks* (per selected project, expandable to
  its sessions), *Duration* (the register: project, task, date, start/end, minutes — with edit/delete actions).
- **Period** — *Day / Week (Mon-first) / Month* with ‹ › navigation, in one merged toolbar with the view switch;
  the metrics card leads with the big total and a budget bar (minutes vs work budget — day minutes, times
  working days for week/month; turns amber past 100%).
- **Keyboard** — `S` starts/stops the timer (keyboard Stop saves with an empty note), `Esc` closes the
  Stop/CSV/New-task popovers, the confirm dialog and the settings drawer (no input focused). The last
  project+task pick is remembered (localStorage), so consecutive days log with one click.
- **CSV / XLSX** — CSV exports the selected project's rows for the period (UTF-8 BOM, Excel-friendly);
  XLSX builds one sheet per project + a Summary sheet (availability %, days worked, totals, averages).
- **Gear (Settings & managers)** — work window start/end, workdays, day minutes, reminder interval,
  reminder toggles, notification permission + test; project and task CRUD (deletes cascade and are confirmed
  with the affected session/minute counts).

## Reminders (browser notifications)

While the GUI tab is **visible** and the clock is inside your work window on a workday, a 60-s scheduler fires a
`Notification` every `reminderIntervalMin`: an *idle* reminder (“Start a task? — or log what you just finished.”)
when nothing is logged today, and a *status* tick (“In progress: Project/Task · elapsed · X of Y min today”)
while a timer runs. Enable permission from the gear → Settings (“Grant”), and set the work window (e.g. `00:00`–
`23:59`) to see ticks immediately. Notifications are suppressed while the tab is hidden; nothing fires outside the window.

## Data & storage

All data lives in one plain JSON file: `~/.dsh/timesheet/timesheet.json` (override with `DSH_TIMESHEET_FILE`).
Schema is versioned (`version: 1`); missing fields self-heal to defaults on load; an unreadable/corrupt file is
reported by the API (`500 STORE_UNREADABLE`) instead of silently reset. The REST surface is loopback-only
(`/api/timesheet/*`).

## REST API (used by the panel, mountable by any host with webServer)

`GET /api/timesheet/state` · `GET /sessions?period=day|week|month&ref=YYYY-MM-DD|YYYY-MM[&projectId&taskId]` ·
`POST /sessions/start` · `POST /sessions/stop` · `POST /sessions` (manual) · `PATCH|DELETE /sessions/:id` ·
`POST /projects` · `PATCH|DELETE /projects/:id` · `POST /tasks` · `PATCH|DELETE /tasks/:id` ·
`PUT /settings` · `GET /export.csv?projectId&period&ref` · `GET /export.xlsx?period&ref`.
Envelope: `{ok:true,…}` / `{ok:false,error,message,guidance?}`; codes map to HTTP 400/404/405/409/500.

## Development

```
npm install && npm run check && npm test   # unit + HTTP e2e (node:test, no deps beyond fflate)
```

UI is ES5 + `React.createElement` via `window.__ModuleLoader__` (no JSX/build step), styles in a component-local
`<style>`. The host half registers the API lazily (`ctx.inject(['webServer'])`) so the bundle also loads on
harnesses without a web server.

## Roadmap (deliberately out of v0.1.0, see DESIGN.md §3)

Excel import, workbench task integration, rates/money, archive, auto-stop, charts, B/C UI variants.

## License

MIT
