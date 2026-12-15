/**
 * dsh-timesheet — Client half: the "Timesheet" right-sidebar tab (DESIGN §8.2).
 *
 * Plain ES5 inside the window.__ModuleLoader__ factory (same conventions as
 * dsh-doc-workflow's client): React via require('react'), no JSX, styles are
 * a component-local <style> element (unmount removes it, document.head is
 * never touched). Data comes from the bundle's REST API under
 * /api/timesheet: /state + /sessions polled every 5 s (revalidation), the
 * live timer ticks every second from the open session's start stamp, and all
 * mutations (start/stop) are POSTs through the same api() helper; error
 * envelopes surface as a toast banner.
 *
 * Layout: header (brand + gear → settings, Task 8), Timer strip (project +
 * task pickers, Start / Stop with note popover), View bar [Projects|Tasks|
 * Duration], Period bar [Day|Week|Month] + prev/next around range.label, and
 * the data area rendering the three read views with per-view totals.
 *
 * @module dsh-timesheet
 */
(function () {
  'use strict';
  var mod = window.__ModuleLoader__;
  if (!mod || typeof mod.load !== 'function') return;
  mod.load({
    id: 'dsh-timesheet',
    factory: function (require) {
      var React = require('react');
      var h = React.createElement;
      var useState = React.useState;
      var useEffect = React.useEffect;
      var useRef = React.useRef;

      var exports = {};

      var NS = 'timesheetPanel';
      var TAB_ID = 'dsh-timesheet';
      var TAB_KIND = 'timesheet';
      var API = '/api/timesheet';
      var POLL_MS = 5000;
      var TICK_MS = 1000;

      var VIEWS = [
        { id: 'projects', label: 'Projects' },
        { id: 'tasks', label: 'Tasks' },
        { id: 'duration', label: 'Duration' },
      ];
      var PERIODS = [
        { id: 'day', label: 'Day' },
        { id: 'week', label: 'Week' },
        { id: 'month', label: 'Month' },
      ];

      var COPY = {
        title: 'Timesheet',
        'guide.title': 'Timesheet',
        'guide.desc': 'Consuntivare l’orario di lavoro: progetti, task e durate con export CSV/XLSX.',
      };

      var CSS = [
        '.ts-panel{--ts-accent:#6128FF;font:13px/1.45 var(--dsw-font-sans,system-ui,sans-serif);',
        'color:var(--dsw-alias-text-primary,#e8e8ef);background:var(--dsw-specific-sidebar-fill,#16161d);',
        'padding:14px 16px 24px;display:flex;flex-direction:column;gap:12px;min-height:100%;box-sizing:border-box;}',
        '.ts-panel *{box-sizing:border-box}',
        '.ts-head{display:flex;align-items:center;justify-content:space-between;gap:8px}',
        '.ts-brand{display:flex;align-items:center;gap:8px;font-size:15px;font-weight:700;letter-spacing:.2px}',
        '.ts-brand svg{flex:0 0 auto}',
        '.ts-gear{appearance:none;border:1px solid var(--dsw-alias-border-primary,#33333f);background:transparent;',
        'color:inherit;border-radius:8px;width:30px;height:30px;display:grid;place-items:center;cursor:pointer}',
        '.ts-gear:hover{background:var(--dsw-alias-surface-hover,#22222c)}',
        '.ts-strip{border:1px solid var(--dsw-alias-border-primary,#33333f);border-radius:10px;padding:10px 12px;',
        'display:flex;flex-wrap:wrap;align-items:center;gap:8px;background:var(--dsw-alias-surface-secondary,#1c1c24)}',
        '.ts-strip.running{border-color:var(--ts-accent)}',
        '.ts-running-ctx{display:flex;align-items:center;gap:8px;flex-wrap:wrap;width:100%}',
        '.ts-dot{width:9px;height:9px;border-radius:50%;background:var(--ts-accent);animation:ts-pulse 1.2s ease-in-out infinite}',
        '@keyframes ts-pulse{0%,100%{opacity:1}50%{opacity:.35}}',
        '.ts-elapsed{font-variant-numeric:tabular-nums;font-size:18px;font-weight:700;letter-spacing:.5px}',
        '.ts-ctx-label{font-weight:600}',
        '.ts-ctx-task{opacity:.75;font-size:12px;max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
        '.ts-select{flex:1 1 130px;min-width:110px;appearance:none;border:1px solid var(--dsw-alias-border-primary,#33333f);',
        'border-radius:8px;padding:6px 8px;background:var(--dsw-alias-surface-primary,#191921);color:inherit;font:inherit;max-width:46%}',
        '.ts-btn{appearance:none;border:0;border-radius:8px;padding:7px 14px;font:inherit;font-weight:600;cursor:pointer;',
        'background:var(--ts-accent);color:#fff}',
        '.ts-btn:disabled{opacity:.45;cursor:not-allowed}',
        '.ts-btn.stop{background:#d64545}',
        '.ts-btn.ghost{background:transparent;color:inherit;border:1px solid var(--dsw-alias-border-primary,#33333f)}',
        '.ts-seg{display:flex;border:1px solid var(--dsw-alias-border-primary,#33333f);border-radius:9px;overflow:hidden;width:100%}',
        '.ts-seg button{flex:1;appearance:none;border:0;background:transparent;color:inherit;font:inherit;font-weight:600;',
        'padding:6px 4px;cursor:pointer}',
        '.ts-seg button.on{background:var(--ts-accent);color:#fff}',
        '.ts-period{display:flex;align-items:center;gap:8px}',
        '.ts-period .ts-seg{flex:0 0 auto;width:auto}',
        '.ts-period .ts-seg button{padding:6px 12px;font-size:12px}',
        '.ts-nav{display:flex;align-items:center;gap:6px;margin-left:auto}',
        '.ts-nav button{appearance:none;border:1px solid var(--dsw-alias-border-primary,#33333f);background:transparent;',
        'color:inherit;border-radius:7px;width:26px;height:26px;cursor:pointer;line-height:1}',
        '.ts-nav button:hover{background:var(--dsw-alias-surface-hover,#22222c)}',
        '.ts-range-label{font-weight:600;font-size:13px;min-width:120px;text-align:center}',
        '.ts-avail{font-size:12px;opacity:.8;margin-left:auto;white-space:nowrap}',
        '.ts-area{border:1px solid var(--dsw-alias-border-primary,#33333f);border-radius:10px;overflow:hidden;flex:1 1 auto}',
        '.ts-totals{display:flex;align-items:center;gap:14px;padding:8px 12px;font-weight:700;font-size:12.5px;',
        'border-bottom:1px solid var(--dsw-alias-border-primary,#33333f);background:var(--dsw-alias-surface-secondary,#1c1c24)}',
        '.ts-totals .ts-avail{margin-left:auto}',
        '.ts-table{width:100%;border-collapse:collapse;font-size:12.5px}',
        '.ts-table th{text-align:left;font-size:11px;text-transform:uppercase;letter-spacing:.4px;opacity:.65;',
        'padding:7px 12px;border-bottom:1px solid var(--dsw-alias-border-primary,#33333f);white-space:nowrap}',
        '.ts-table td{padding:7px 12px;border-bottom:1px solid var(--dsw-alias-border-separator,#26262f);vertical-align:top}',
        '.ts-table tr:last-child td{border-bottom:0}',
        '.ts-table tr.ts-clickable{cursor:pointer}',
        '.ts-table tr.ts-clickable:hover td{background:var(--dsw-alias-surface-hover,#22222c)}',
        '.ts-num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}',
        '.ts-muted{opacity:.6;font-size:11.5px;max-width:240px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
        '.ts-chev{display:inline-block;width:14px;text-align:center;cursor:pointer;user-select:none}',
        '.ts-empty{padding:26px 12px;text-align:center;opacity:.65;font-size:12.5px}',
        '.ts-loading{padding:30px 12px;text-align:center;opacity:.6;font-size:12.5px}',
        '.ts-sub section{border-bottom:1px solid var(--dsw-alias-border-separator,#26262f)}',
        '.ts-sub section:last-child{border-bottom:0}',
        '.ts-pop{position:relative}',
        '.ts-popover{position:absolute;right:0;top:calc(100% + 6px);z-index:30;width:250px;border:1px solid var(--dsw-alias-border-primary,#33333f);',
        'border-radius:10px;background:var(--dsw-alias-surface-primary,#1b1b23);padding:10px;box-shadow:0 8px 24px rgba(0,0,0,.45)}',
        '.ts-popover textarea{width:100%;min-height:64px;resize:vertical;border:1px solid var(--dsw-alias-border-primary,#33333f);',
        'border-radius:8px;background:var(--dsw-alias-surface-secondary,#15151b);color:inherit;font:inherit;padding:6px 8px}',
        '.ts-pop-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:8px}',
        '.ts-toast{position:sticky;top:8px;align-self:center;z-index:40;max-width:92%;padding:8px 14px;border-radius:9px;',
        'font-size:12.5px;font-weight:600;background:#d64545;color:#fff;box-shadow:0 6px 18px rgba(0,0,0,.4)}',
        '.ts-dot-color{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:7px;vertical-align:baseline}',
      ].join('\n');

      function apiCall(path, opts) {
        opts = opts || {};
        var init = { method: opts.method || 'GET', headers: {} };
        if (opts.body !== undefined) {
          init.headers['content-type'] = 'application/json';
          init.body = JSON.stringify(opts.body);
        }
        return fetch(API + path, init).then(function (res) {
          return res.json().then(function (data) {
            if (!res.ok || data.ok === false) {
              var err = new Error(data.message || ('HTTP ' + res.status));
              err.code = data.error;
              err.session = data.session;
              throw err;
            }
            return data;
          });
        });
      }

      function fmtHM(min) {
        min = Math.max(0, Math.round(min || 0));
        var hh = Math.floor(min / 60), mm = min % 60;
        return hh + 'h ' + (mm < 10 ? '0' : '') + mm + 'm';
      }

      function fmtElapsed(ms) {
        var s = Math.max(0, Math.floor(ms / 1000));
        var hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60;
        var p = function (n) { return (n < 10 ? '0' : '') + n; };
        return p(hh) + ':' + p(mm) + ':' + p(ss);
      }

      function todayRefLocal() {
        var d = new Date();
        var p = function (n) { return (n < 10 ? '0' : '') + n; };
        return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
      }

      function hhmmOf(iso) {
        var m = /^\d{4}-\d{2}-\d{2}T(\d{2}:\d{2})/.exec(iso || '');
        return m ? m[1] : '';
      }

      exports.inject = ['slots', 'locale', 'sidebarRightTabs'];

      exports.apply = function (ctx) {
        var t = ctx.locale.bind(NS);

        // Shared live state so the poll and the mounted panel agree (same
        // pattern as doc-workflow: timer keeps it fresh, panel reads it).
        var cache = { state: null, sessions: null, receivedAt: 0, skewMs: 0 };

        function TimesheetBody() {
          var _tick = useState(0); var tick = _tick[0], setTick = _tick[1];
          var _view = useState('projects'); var view = _view[0], setView = _view[1];
          var _period = useState('day'); var period = _period[0], setPeriod = _period[1];
          var _ref = useState(todayRefLocal()); var ref = _ref[0], setRef = _ref[1];
          var _projSel = useState(null); var projectId = _projSel[0], setProjectId = _projSel[1];
          var _taskSel = useState(null); var taskId = _taskSel[0], setTaskId = _taskSel[1];
          var _stopOpen = useState(false); var stopOpen = _stopOpen[0], setStopOpen = _stopOpen[1];
          var _note = useState(''); var note = _note[0], setNote = _note[1];
          var _expanded = useState(null); var expandedTask = _expanded[0], setExpandedTask = _expanded[1];
          var _toast = useState(null); var toast = _toast[0], setToast = _toast[1];
          var _busy = useState(false); var busy = _busy[0], setBusy = _busy[1];
          var _second = useState(0); var second = _second[0], setSecond = _second[1];
          var toastTimer = useRef(null);

          var state = cache.state;
          var sessionsData = cache.sessions;

          function showToast(message) {
            setToast(message);
            if (toastTimer.current) clearTimeout(toastTimer.current);
            toastTimer.current = setTimeout(function () { setToast(null); }, 4000);
          }
          useEffect(function () {
            return function () { if (toastTimer.current) clearTimeout(toastTimer.current); };
          }, []);

          // ---- data loading (state + sessions for the selected period) ----
          var load = useRef(null);
          load.current = function () {
            return Promise.all([
              apiCall('/state'),
              apiCall('/sessions?period=' + encodeURIComponent(period) + '&ref=' + encodeURIComponent(ref)),
            ]).then(function (res) {
              cache.state = res[0];
              cache.sessions = res[1];
              cache.receivedAt = Date.now();
              cache.skewMs = Date.parse(res[0].serverNow || '') - Date.now();
              setTick(function (n) { return n + 1; });
            }).catch(function (err) {
              showToast(err.message || 'timesheet API unreachable');
            });
          };

          useEffect(function () {
            load.current();
            var iv = setInterval(function () { load.current(); }, POLL_MS);
            return function () { clearInterval(iv); };
          }, [period, ref]);

          // ---- live elapsed ticker (1 s) whenever a session is open ----
          var openSession = state ? state.openSession : null;
          useEffect(function () {
            if (!openSession) return undefined;
            var iv = setInterval(function () { setSecond(function (n) { return n + 1; }); }, TICK_MS);
            return function () { clearInterval(iv); };
          }, [openSession && openSession.id]);

          // ---- keep a sensible project/task selection for the timer strip ----
          var projects = state ? state.projects : [];
          var tasks = state ? state.tasks : [];
          useEffect(function () {
            if (!state) return;
            if (projects.length === 0) { if (projectId !== null) setProjectId(null); return; }
            var cur = projects.find(function (p) { return p.id === projectId; });
            if (!cur) setProjectId(projects[0].id);
          }, [state && projects.length, projectId]);
          useEffect(function () {
            if (!state) return;
            var scoped = tasks.filter(function (x) { return x.projectId === projectId; });
            var cur = scoped.find(function (x) { return x.id === taskId; });
            if (!cur) setTaskId(scoped.length > 0 ? scoped[0].id : null);
          }, [projectId, taskId, state && tasks.length]);

          // ---- start / stop ----
          function startTimer() {
            if (!projectId || !taskId) { showToast('Pick a project and a task first'); return; }
            setBusy(true);
            apiCall('/sessions/start', { method: 'POST', body: { projectId: projectId, taskId: taskId } })
              .then(function () { setStopOpen(false); })
              .catch(function (err) {
                showToast(err.code === 'SESSION_OPEN'
                  ? (err.message + ' — ' + (err.guidance || 'stop the running timer first'))
                  : (err.message || 'start failed'));
              })
              .then(function () { setBusy(false); load.current(); });
          }
          function stopTimer() {
            if (!openSession) return;
            setBusy(true);
            apiCall('/sessions/stop', { method: 'POST', body: { id: openSession.id, note: note } })
              .catch(function (err) { showToast(err.message || 'stop failed'); })
              .then(function () {
                setBusy(false); setStopOpen(false); setNote('');
                load.current();
              });
          }

          // ---- derived data for the views ----
          var sessionList = sessionsData ? sessionsData.sessions : [];
          var closed = sessionList.filter(function (s) { return s.end !== null; });
          var range = sessionsData ? sessionsData.range : null;
          var totals = sessionsData ? sessionsData.totals : { minutes: 0, count: 0 };
          var settings = state ? state.settings : null;

          function projectsAgg() {
            var map = {};
            projects.forEach(function (p) { map[p.id] = { project: p, minutes: 0, count: 0 }; });
            closed.forEach(function (s) {
              var b = map[s.projectId];
              if (!b) return;
              b.minutes += s.durationMin;
              b.count += 1;
            });
            return projects.map(function (p) { return map[p.id]; });
          }

          function tasksAgg() {
            var scoped = tasks.filter(function (x) { return x.projectId === projectId; });
            var byTask = {};
            closed.forEach(function (s) {
              if (s.projectId !== projectId) return;
              var b = byTask[s.taskId] || (byTask[s.taskId] = { minutes: 0, sessions: [] });
              b.minutes += s.durationMin;
              b.sessions.push(s);
            });
            return scoped.map(function (task) {
              var b = byTask[task.id] || { minutes: 0, sessions: [] };
              return { task: task, minutes: b.minutes, count: b.sessions.length, sessions: b.sessions };
            });
          }

          function availabilityText() {
            if (!settings || !range) return '';
            if (period === 'day') {
              if (!settings.dayMinutes) return '';
              var pct = Math.round((totals.minutes * 100) / settings.dayMinutes);
              return 'Availability ' + pct + '% of ' + fmtHM(settings.dayMinutes);
            }
            var denom = (range.workdayCount || 0) * settings.dayMinutes;
            if (!denom) return '';
            var p2 = Math.round((totals.minutes * 100) / denom);
            return 'Availability ' + p2 + '% (' + range.workdayCount + ' workdays)';
          }

          // ---- render sections ----
          function renderHeader() {
            return h('div', { className: 'ts-head' },
              h('div', { className: 'ts-brand' },
                h('svg', { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none',
                  stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' },
                  h('circle', { cx: 12, cy: 13, r: 8 }),
                  h('path', { d: 'M12 9v4l2.5 2.5' }),
                  h('path', { d: 'M9 2h6' })),
                h('span', null, t('title'))),
              h('button', { className: 'ts-gear', title: 'Settings', type: 'button',
                onClick: function () { showToast('Settings panel arrives with the settings task'); } },
                h('svg', { width: 15, height: 15, viewBox: '0 0 24 24', fill: 'none',
                  stroke: 'currentColor', strokeWidth: 2 },
                  h('circle', { cx: 12, cy: 12, r: 3.2 }),
                  h('path', { d: 'M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1' }))));
          }

          function renderTimerStrip() {
            if (openSession) {
              var sp = projects.find(function (p) { return p.id === openSession.projectId; });
              var st = tasks.find(function (x) { return x.id === openSession.taskId; });
              var elapsedMs = (Date.now() + cache.skewMs) - Date.parse(openSession.start);
              return h('div', { className: 'ts-strip running' },
                h('div', { className: 'ts-running-ctx' },
                  h('span', { className: 'ts-dot' }),
                  h('span', { className: 'ts-ctx-label' }, sp ? sp.name : '—'),
                  st ? h('span', { className: 'ts-ctx-task' }, st.title) : null,
                  h('span', { className: 'ts-ctx-task' }, hhmmOf(openSession.start) + ' →'),
                  h('span', { style: { flex: '1 1 auto' } }),
                  h('span', { className: 'ts-elapsed' }, fmtElapsed(elapsedMs)),
                  h('div', { className: 'ts-pop' },
                    h('button', { className: 'ts-btn stop', type: 'button', disabled: busy,
                      onClick: function () { setStopOpen(!stopOpen); } }, 'Stop'),
                    stopOpen ? h('div', { className: 'ts-popover' },
                      h('div', { style: { fontSize: '12px', fontWeight: 700, marginBottom: 6 } }, 'Note (optional)'),
                      h('textarea', { value: note, placeholder: 'What did you do on this?',
                        onChange: function (e) { setNote(e.target.value); } }),
                      h('div', { className: 'ts-pop-actions' },
                        h('button', { className: 'ts-btn ghost', type: 'button',
                          onClick: function () { setStopOpen(false); setNote(''); } }, 'Cancel'),
                        h('button', { className: 'ts-btn stop', type: 'button', disabled: busy,
                          onClick: stopTimer }, 'Stop timer'))) : null)));
              }
              return h('div', { className: 'ts-strip' },
                h('select', { className: 'ts-select', value: projectId || '',
                  onChange: function (e) { setProjectId(e.target.value); } },
                  h('option', { value: '' }, projects.length ? 'Project…' : 'No projects yet'),
                  projects.map(function (p) {
                    return h('option', { key: p.id, value: p.id }, p.name);
                  })),
                h('select', { className: 'ts-select', value: taskId || '',
                  onChange: function (e) { setTaskId(e.target.value); } },
                  h('option', { value: '' }, 'Task…'),
                  tasks.filter(function (x) { return x.projectId === projectId; }).map(function (x) {
                    return h('option', { key: x.id, value: x.id }, x.title);
                  })),
                h('button', { className: 'ts-btn', type: 'button', disabled: busy || !projectId || !taskId,
                  onClick: startTimer },
                  h('span', null, '▶ Start')));
          }

          function renderViewBar() {
            return h('div', { className: 'ts-seg' }, VIEWS.map(function (v) {
              return h('button', { key: v.id, type: 'button', className: view === v.id ? 'on' : '',
                onClick: function () { setView(v.id); setExpandedTask(null); } }, v.label);
            }));
          }

          function renderPeriodBar() {
            return h('div', { className: 'ts-period' },
              h('div', { className: 'ts-seg' }, PERIODS.map(function (p) {
                return h('button', { key: p.id, type: 'button', className: period === p.id ? 'on' : '',
                  onClick: function () { setPeriod(p.id); setRef(todayRefLocal()); } }, p.label);
              })),
              h('div', { className: 'ts-nav' },
                h('button', { type: 'button', title: 'Previous',
                  onClick: function () { if (range) setRef(range.prevRef); } }, '‹'),
                h('span', { className: 'ts-range-label' }, range ? range.label : '…'),
                h('button', { type: 'button', title: 'Next',
                  onClick: function () { if (range) setRef(range.nextRef); } }, '›')));
          }

          function totalsBar() {
            return h('div', { className: 'ts-totals' },
              h('span', null, 'Total ', fmtHM(totals.minutes), ' · ', totals.count, ' session', totals.count === 1 ? '' : 's'),
              availabilityText() ? h('span', { className: 'ts-avail' }, availabilityText()) : null);
          }

          function renderProjectsView() {
            var rows = projectsAgg();
            if (rows.length === 0) {
              return h('div', { className: 'ts-empty' }, 'No projects yet — create one (gear menu) and start logging.');
            }
            return h('div', { className: 'ts-area' },
              totalsBar(),
              h('table', { className: 'ts-table' },
                h('thead', null, h('tr', null,
                  h('th', null, 'Project'), h('th', { className: 'ts-num' }, 'Sessions'),
                  h('th', { className: 'ts-num' }, 'Total'), h('th', { className: 'ts-num' }, 'Avail.'))),
                h('tbody', null, rows.map(function (r) {
                  var denom = (range ? range.workdayCount : 0) * (settings ? settings.dayMinutes : 0);
                  var pct = denom ? Math.round((r.minutes * 100) / denom) : 0;
                  return h('tr', { key: r.project.id, className: 'ts-clickable',
                    onClick: function () { setProjectId(r.project.id); setView('tasks'); setExpandedTask(null); } },
                    h('td', null,
                      h('span', { className: 'ts-dot-color', style: { background: r.project.color } }),
                      r.project.name),
                    h('td', { className: 'ts-num' }, r.count),
                    h('td', { className: 'ts-num' }, fmtHM(r.minutes)),
                    h('td', { className: 'ts-num' }, pct + '%'));
                }))));
          }

          function renderTasksView() {
            if (projects.length === 0) {
              return h('div', { className: 'ts-area' }, h('div', { className: 'ts-empty' }, 'No projects yet.'));
            }
            var rows = tasksAgg();
            return h('div', null,
              h('div', { className: 'ts-strip' },
                h('select', { className: 'ts-select', style: { maxWidth: '100%', flex: '1 1 100%' },
                  value: projectId || '', onChange: function (e) { setProjectId(e.target.value); setExpandedTask(null); } },
                  projects.map(function (p) { return h('option', { key: p.id, value: p.id }, p.name); }))),
              h('div', { className: 'ts-area' },
                totalsBar(),
                rows.length === 0
                  ? h('div', { className: 'ts-empty' }, 'No tasks for this project — add one (gear menu).')
                  : h('table', { className: 'ts-table' },
                      h('thead', null, h('tr', null,
                        h('th', { style: { width: 20 } }, ''), h('th', null, 'Task'),
                        h('th', { className: 'ts-num' }, 'Sessions'), h('th', { className: 'ts-num' }, 'Total'))),
                      h('tbody', null, rows.map(function (r) {
                        var isOpen = expandedTask === r.task.id;
                        var kids = [];
                        kids.push(h('tr', { key: r.task.id },
                          h('td', null,
                            h('span', { className: 'ts-chev',
                              onClick: function () { setExpandedTask(isOpen ? null : r.task.id); } }, isOpen ? '▾' : '▸')),
                          h('td', null, h('div', { style: { fontWeight: 600 } }, r.task.title),
                            r.task.description ? h('div', { className: 'ts-muted' }, r.task.description) : null),
                          h('td', { className: 'ts-num' }, r.count),
                          h('td', { className: 'ts-num' }, fmtHM(r.minutes))));
                        if (isOpen) {
                          kids.push(h('tr', { key: r.task.id + '/sub' },
                            h('td', { colSpan: 4, style: { padding: 0 } },
                              r.sessions.length === 0
                                ? h('div', { className: 'ts-empty', style: { padding: '12px' } }, 'No sessions in this period')
                                : h('table', { className: 'ts-table ts-sub' },
                                    h('tbody', null, r.sessions.map(function (s, i) {
                                      return h('tr', { key: s.id || i },
                                        h('td', null, s.date + ' · ' + hhmmOf(s.start) + '–' + hhmmOf(s.end)),
                                        h('td', { className: 'ts-num' }, fmtHM(s.durationMin)),
                                        h('td', { className: 'ts-muted' }, s.note || ''));
                                    })) ))));
                        }
                        return kids;
                      })))));
          }

          function renderDurationView() {
            var taskMap = {};
            tasks.forEach(function (x) { taskMap[x.id] = x; });
            var projMap = {};
            projects.forEach(function (p) { projMap[p.id] = p; });
            return h('div', { className: 'ts-area' },
              totalsBar(),
              closed.length === 0
                ? h('div', { className: 'ts-empty' }, 'No sessions in this period.')
                : h('table', { className: 'ts-table' },
                    h('thead', null, h('tr', null,
                      h('th', null, 'Date'), h('th', null, 'Project'), h('th', null, 'Task'),
                      h('th', null, 'Start'), h('th', null, 'End'), h('th', { className: 'ts-num' }, 'Min'))),
                    h('tbody', null, closed.map(function (s, i) {
                      var t2 = taskMap[s.taskId];
                      var p2 = projMap[s.projectId];
                      return h('tr', { key: s.id || i },
                        h('td', { style: { whiteSpace: 'nowrap' } }, s.date),
                        h('td', { style: { whiteSpace: 'nowrap' } },
                          h('span', { className: 'ts-dot-color', style: { background: p2 ? p2.color : '#888' } }),
                          p2 ? p2.name : '—'),
                        h('td', null,
                          h('div', { style: { fontWeight: 600 } }, t2 ? t2.title : '(deleted task)'),
                          t2 && t2.description ? h('div', { className: 'ts-muted' }, t2.description) : null),
                        h('td', null, hhmmOf(s.start)),
                        h('td', null, hhmmOf(s.end)),
                        h('td', { className: 'ts-num' }, s.durationMin));
                    }))));
          }

          return h('div', { className: 'ts-panel' },
            h('style', null, CSS),
            toast ? h('div', { className: 'ts-toast' }, toast) : null,
            renderHeader(),
            state ? renderTimerStrip() : h('div', { className: 'ts-loading' }, 'Loading…'),
            renderViewBar(),
            renderPeriodBar(),
            !state || !sessionsData
              ? h('div', { className: 'ts-loading' }, 'Loading…')
              : view === 'projects' ? renderProjectsView()
              : view === 'tasks' ? renderTasksView()
              : renderDurationView(),
            h('div', { style: { fontSize: '10.5px', opacity: .45, textAlign: 'center' } },
              'dsh-timesheet v0.1.0'));
        }

        ctx.effect(function () {
          return ctx.locale.register(NS, COPY);
        }, 'timesheet.locale');

        ctx.effect(function () {
          return ctx.sidebarRightTabs.register({
            id: TAB_ID,
            kind: TAB_KIND,
            multiple: false,
            title: function () { return t('title'); },
            guide: [{
              id: 'timesheet',
              order: 32,
              title: function () { return t('guide.title'); },
              description: function () { return t('guide.desc'); },
            }],
          });
        }, 'timesheet.type');

        ctx.effect(function () {
          return ctx.slots.inject('sidebar.right.pane.tab', function () {
            return ctx.slots.register({
              name: 'sidebar.right.pane.tab',
              key: TAB_ID,
              locale: NS,
              inject: function () { return {}; },
            }, TimesheetBody);
          });
        }, 'timesheet.body');
      };
      return exports;
    },
  });
})();
