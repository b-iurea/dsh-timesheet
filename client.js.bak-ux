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
      var SCHED_MS = 60000;
      var NOTIF_KEY = 'ts.notif.lastFired';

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
        '.ts-toast.ok{background:#30a46c}',
        '.ts-panel{position:relative}',
        '.ts-iconbtn{appearance:none;border:0;background:transparent;color:inherit;cursor:pointer;font-size:13px;padding:4px 6px;border-radius:6px}',
        '.ts-iconbtn:hover{background:var(--dsw-alias-surface-hover,#22222c)}',
        '.ts-qadd{border:1px solid var(--dsw-alias-border-primary,#33333f);border-radius:10px;overflow:hidden}',
        '.ts-qadd-head{display:flex;align-items:center;justify-content:space-between;padding:7px 12px;cursor:pointer;',
        'font-weight:700;font-size:12px;text-transform:uppercase;letter-spacing:.4px;background:var(--dsw-alias-surface-secondary,#1c1c24)}',
        '.ts-form{display:flex;flex-wrap:wrap;gap:8px;padding:10px 12px;align-items:flex-end}',
        '.ts-field{display:flex;flex-direction:column;gap:3px;font-size:11px;font-weight:600;opacity:.9}',
        '.ts-field input,.ts-field select,.ts-field textarea{font:inherit;padding:5px 7px;border-radius:7px;',
        'border:1px solid var(--dsw-alias-border-primary,#33333f);background:var(--dsw-alias-surface-primary,#15151b);color:inherit;max-width:100%}',
        '.ts-err{color:#ff6b6e;font-size:11px;font-weight:600;width:100%}',
        '.ts-scrim{position:absolute;inset:0;z-index:50;background:rgba(8,8,12,.55);display:flex;justify-content:flex-end}',
        '.ts-scrim.center{justify-content:center}',
        '.ts-drawer{width:min(92%,340px);height:100%;overflow-y:auto;background:var(--dsw-specific-sidebar-fill,#18181f);border-left:1px solid var(--dsw-alias-border-primary,#33333f);padding:12px;display:flex;flex-direction:column;gap:10px}',
        '.ts-drawer-head{display:flex;align-items:center;justify-content:space-between}',
        '.ts-modal-card{width:min(88%,310px);margin-top:14vh;background:var(--dsw-alias-surface-primary,#1b1b23);border:1px solid var(--dsw-alias-border-primary,#33333f);border-radius:12px;padding:14px;display:flex;flex-direction:column;gap:10px;max-height:72vh;overflow-y:auto}',
        '.ts-swatch{width:22px;height:22px;border-radius:50%;border:2px solid transparent;cursor:pointer;padding:0;appearance:none}',
        '.ts-swatch.on{border-color:#fff;box-shadow:0 0 0 2px var(--ts-accent)}',
        '.ts-checkrow{display:flex;gap:4px;flex-wrap:wrap}',
        '.ts-checkrow label{display:flex;align-items:center;gap:4px;font-size:11.5px;border:1px solid var(--dsw-alias-border-primary,#33333f);border-radius:7px;padding:4px 7px;cursor:pointer}',
        '.ts-perm{font-size:11.5px;opacity:.8;display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
        '.ts-qa-rows{display:flex;flex-direction:column;gap:8px;padding:10px 12px;border-top:1px solid var(--dsw-alias-border-separator,#26262f)}',
        '.ts-qa-row{display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end;border:1px solid var(--dsw-alias-border-separator,#26262f);border-radius:9px;padding:8px 9px}',
        '.ts-qa-row .ts-field{flex:1 1 110px}',
        '.ts-qa-row .ts-field.desc{flex:1 1 100%}',
        '.ts-qa-x{appearance:none;border:0;background:transparent;color:inherit;opacity:.55;cursor:pointer;font-size:13px;padding:4px 7px;border-radius:6px;align-self:flex-start}',
        '.ts-qa-x:hover{opacity:1;background:rgba(214,68,68,.18);color:#ff8b8e}',
        '.ts-qa-sum{font-size:11.5px;opacity:.75;margin-left:auto;white-space:nowrap}',
        '.ts-qa-foot{display:flex;align-items:center;gap:8px;padding:2px 12px 12px}',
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

      function pad2(n) { return (n < 10 ? '0' : '') + n; }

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
        return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
      }

      function hhmmOf(iso) {
        var m = /^\d{4}-\d{2}-\d{2}T(\d{2}:\d{2})/.exec(iso || '');
        return m ? m[1] : '';
      }

      var HM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

      function startDownload(path) {
        var a = document.createElement('a');
        a.href = API + path;
        a.download = '';
        document.body.appendChild(a);
        a.click();
        setTimeout(function () { document.body.removeChild(a); }, 0);
      }

      var SWATCHES = ['#6128FF', '#3E63DD', '#30A46C', '#F5A524', '#E5484D', '#D6409F', '#9D57EC', '#64748B'];

      var WEEKDAY_LABELS = [['Mon', 1], ['Tue', 2], ['Wed', 3], ['Thu', 4], ['Fri', 5], ['Sat', 6], ['Sun', 0]];

      exports.inject = ['slots', 'locale', 'sidebarRightTabs'];

      exports.apply = function (ctx) {
        var t = ctx.locale.bind(NS);
        // cordis EntryFiber consumes apply()'s return as the disposer set — it
        // must be an iterable (undefined fails activation), so collect the effects.
        var disposals = [];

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
          var _settings = useState(false); var settingsOpen = _settings[0], setSettingsOpen = _settings[1];
          var _drawerTab = useState('settings'); var drawerTab = _drawerTab[0], setDrawerTab = _drawerTab[1];
          var _qaOpen = useState(false); var qaOpen = _qaOpen[0], setQaOpen = _qaOpen[1];
          var _qa = useState({ date: '', rows: [{ projectId: '', taskId: '', start: '', end: '', description: '' }] }); var qa = _qa[0], setQa = _qa[1];
          var _qaErr = useState(''); var qaErr = _qaErr[0], setQaErr = _qaErr[1];
          var _newTaskOpen = useState(false); var newTaskOpen = _newTaskOpen[0], setNewTaskOpen = _newTaskOpen[1];
          var _nt = useState({ title: '', description: '' }); var nt = _nt[0], setNt = _nt[1];
          var _confirm = useState(null); var confirmStart = _confirm[0], setConfirmStart = _confirm[1];
          var _confirmNote = useState(''); var confirmNote = _confirmNote[0], setConfirmNote = _confirmNote[1];
          var _editing = useState(null); var editing = _editing[0], setEditing = _editing[1];
          var _np = useState(null); var npForm = _np[0], setNpForm = _np[1];
          var _editProject = useState(null); var editProject = _editProject[0], setEditProject = _editProject[1];
          var _ntm = useState(null); var ntmForm = _ntm[0], setNtmForm = _ntm[1];
          var _editTask = useState(null); var editTask = _editTask[0], setEditTask = _editTask[1];
          var _settingsForm = useState(null); var settingsForm = _settingsForm[0], setSettingsForm = _settingsForm[1];
          var _csvMenu = useState(false); var csvMenu = _csvMenu[0], setCsvMenu = _csvMenu[1];
          var _toastOk = useState(false); var toastOk = _toastOk[0], setToastOk = _toastOk[1];

          var state = cache.state;
          var sessionsData = cache.sessions;

          function showToast(message, ok) {
            setToastOk(!!ok);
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

          // ---- reminder scheduler (Task 9): 60 s tick while mounted ----
          function fireNotification(mode, todayData) {
            var st = cache.state;
            if (!st) return;
            var settings = st.settings;
            var now = new Date();
            var hm = pad2(now.getHours()) + ':' + pad2(now.getMinutes());
            if (settings.workDays.indexOf(now.getDay()) < 0) return;
            if (hm < settings.workStart || hm > settings.workEnd) return;
            if (mode === 'idle' && !settings.remindersEnabled) return;
            if (mode === 'running' && !settings.statusTickEnabled) return;
            if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
            var last = null;
            try { last = JSON.parse(localStorage.getItem(NOTIF_KEY) || 'null'); } catch (e) { last = null; }
            if (last && last.mode === mode && last.at &&
                (now.getTime() - Date.parse(last.at)) < settings.reminderIntervalMin * 60000) return;
            var title = 'dsh-timesheet';
            var body;
            if (mode === 'running' && st.openSession) {
              var sp = st.projects.find(function (x) { return x.id === st.openSession.projectId; });
              var tk = st.tasks.find(function (x) { return x.id === st.openSession.taskId; });
              var elapsedMin = Math.max(0, Math.round((Date.now() + cache.skewMs - Date.parse(st.openSession.start)) / 60000));
              var doneMin = todayData ? todayData.totals.minutes : 0;
              body = 'In progress: ' + (sp ? sp.name : '—') + '/' + (tk ? tk.title : '—') +
                ' · ' + fmtHM(elapsedMin) + ' · ' + doneMin + ' of ' + settings.dayMinutes + ' min today';
            } else {
              body = 'Start a task? — or log what you just finished.';
            }
            try {
              var n = new Notification(title, { body: body, tag: 'dsh-timesheet-' + mode });
              n.onclick = function () { window.focus(); };
              localStorage.setItem(NOTIF_KEY, JSON.stringify({ mode: mode, at: now.toISOString() }));
            } catch (e) { /* Notification constructor can throw on some embedders */ }
          }
          useEffect(function () {
            var iv = setInterval(function () {
              if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
              var st = cache.state;
              if (!st) return;
              var mode = st.openSession ? 'running' : 'idle';
              if (mode === 'idle' && !st.settings.remindersEnabled) return;
              if (mode === 'running' && !st.settings.statusTickEnabled) return;
              if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
              apiCall('/sessions?period=day&ref=' + encodeURIComponent(todayRefLocal()))
                .then(function (data) {
                  if (mode === 'idle' && data.totals.count > 0 && !st.openSession) return; // day already logged
                  fireNotification(mode, data);
                })
                .catch(function () { /* scheduler is best-effort */ });
            }, SCHED_MS);
            return function () { clearInterval(iv); };
          }, []);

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
              h('div', { style: { display: 'flex', alignItems: 'center', gap: 4 } },
                h('div', { className: 'ts-pop' },
                  h('button', { className: 'ts-iconbtn', type: 'button', title: 'Export CSV (pick project)',
                    onClick: function () { setCsvMenu(!csvMenu); } }, 'CSV'),
                  csvMenu ? h('div', { className: 'ts-popover', style: { width: 190 } },
                    h('div', { style: { fontSize: '11px', fontWeight: 700, marginBottom: 6 } }, 'Export ' + (range ? range.label : '') + ' as CSV'),
                    projects.map(function (p) {
                      return h('button', { key: p.id, type: 'button', className: 'ts-iconbtn', style: { display: 'block', width: '100%', textAlign: 'left' },
                        onClick: function () {
                          setCsvMenu(false);
                          startDownload('/export.csv?projectId=' + encodeURIComponent(p.id) + '&period=' + period + '&ref=' + encodeURIComponent(ref));
                        } },
                        h('span', null, h('span', { className: 'ts-dot-color', style: { background: p.color } }), p.name));
                    })) : null),
                h('button', { className: 'ts-iconbtn', type: 'button', title: 'Export XLSX (all projects + Summary)',
                  onClick: function () { startDownload('/export.xlsx?period=' + period + '&ref=' + encodeURIComponent(ref)); } }, 'XLSX'),
                h('button', { className: 'ts-gear', title: 'Settings & managers', type: 'button',
                  onClick: function () {
                    setSettingsForm(state ? JSON.parse(JSON.stringify(state.settings)) : null);
                    setSettingsOpen(true);
                  } },
                  h('svg', { width: 15, height: 15, viewBox: '0 0 24 24', fill: 'none',
                    stroke: 'currentColor', strokeWidth: 2 },
                    h('circle', { cx: 12, cy: 12, r: 3.2 }),
                    h('path', { d: 'M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1' })))))
          }

          function requestStart() {
            if (!projectId || !taskId) { showToast('Pick a project and a task first'); return; }
            if (openSession) {
              setConfirmNote('');
              setConfirmStart({ projectId: projectId, taskId: taskId });
            } else {
              startTimer();
            }
          }
          function confirmStopAndStart() {
            if (!openSession) return;
            setBusy(true);
            apiCall('/sessions/stop', { method: 'POST', body: { id: openSession.id, note: confirmNote } })
              .then(function () {
                return apiCall('/sessions/start', { method: 'POST', body: confirmStart });
              })
              .catch(function (err) { showToast(err.message || 'stop+start failed'); })
              .then(function () {
                setBusy(false); setConfirmStart(null); setConfirmNote(''); setStopOpen(false); setNote('');
                load.current();
              });
          }
          function createTaskFromStrip() {
            var title = (nt.title || '').trim();
            if (!title || !projectId) { showToast('Task title is required'); return; }
            setBusy(true);
            apiCall('/tasks', { method: 'POST', body: { projectId: projectId, title: title, description: (nt.description || '').trim() } })
              .then(function (res) {
                setTaskId(res.task.id);
                setNt({ title: '', description: '' });
                setNewTaskOpen(false);
                showToast('Task created', true);
              })
              .catch(function (err) { showToast(err.message || 'task create failed'); })
              .then(function () { setBusy(false); load.current(); });
          }

          function renderTimerStrip() {
            var runningRow = null;
            if (openSession) {
              var sp = projects.find(function (p) { return p.id === openSession.projectId; });
              var st = tasks.find(function (x) { return x.id === openSession.taskId; });
              var elapsedMs = (Date.now() + cache.skewMs) - Date.parse(openSession.start);
              runningRow = h('div', { className: 'ts-running-ctx' },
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
                        onClick: stopTimer }, 'Stop timer'))) : null));
            }
            var pickerRow = h('div', { className: 'ts-running-ctx' },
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
              projectId ? h('button', { className: 'ts-iconbtn', type: 'button', title: 'New task in this project',
                onClick: function () { setNewTaskOpen(!newTaskOpen); } }, '＋') : null,
              h('div', { className: 'ts-pop' },
                h('button', { className: 'ts-btn', type: 'button', disabled: busy || !projectId || !taskId,
                  onClick: requestStart }, '▶ Start'),
                newTaskOpen ? h('div', { className: 'ts-popover', style: { width: 230 } },
                  h('div', { style: { fontSize: '11px', fontWeight: 700, marginBottom: 6 } }, 'New task'),
                  h('input', { style: { width: '100%', marginBottom: 6, padding: '5px 7px', borderRadius: 7,
                    border: '1px solid var(--dsw-alias-border-primary,#33333f)', background: '#15151b', color: 'inherit', font: 'inherit' },
                    placeholder: 'Title', value: nt.title,
                    onChange: function (e) { setNt({ title: e.target.value, description: nt.description }); } }),
                  h('textarea', { style: { width: '100%', minHeight: 48, padding: '5px 7px', borderRadius: 7,
                    border: '1px solid var(--dsw-alias-border-primary,#33333f)', background: '#15151b', color: 'inherit', font: 'inherit' },
                    placeholder: 'Description (optional)', value: nt.description,
                    onChange: function (e) { setNt({ title: nt.title, description: e.target.value }); } }),
                  h('div', { className: 'ts-pop-actions' },
                    h('button', { className: 'ts-btn ghost', type: 'button',
                      onClick: function () { setNewTaskOpen(false); setNt({ title: '', description: '' }); } }, 'Cancel'),
                    h('button', { className: 'ts-btn', type: 'button', disabled: busy,
                      onClick: createTaskFromStrip }, 'Create'))) : null));
            return h('div', { className: openSession ? 'ts-strip running' : 'ts-strip' }, runningRow, pickerRow);
          }

          function qaPrefillDate() {
            return period === 'day' ? ref : todayRefLocal();
          }
          function qaBaseRow(projectId) {
            return { projectId: projectId || '', taskId: '', start: '', end: '', description: '' };
          }
          function qaToggle() {
            var open = !qaOpen;
            setQaOpen(open);
            if (open) setQa({ date: qaPrefillDate(), rows: [qaBaseRow('')] });
            setQaErr('');
          }
          function qaSetDate(value) {
            setQa({ date: value, rows: qa.rows });
          }
          function qaSetRow(i, key, value) {
            var rows = qa.rows.map(function (r, ri) {
              if (ri !== i) return r;
              var nr = Object.assign({}, r);
              nr[key] = value;
              if (key === 'projectId') nr.taskId = '';
              return nr;
            });
            setQa({ date: qa.date, rows: rows });
          }
          function qaAddRow() {
            var last = qa.rows[qa.rows.length - 1];
            var row = { projectId: last ? last.projectId : '', taskId: '',
              start: last ? last.end : '', end: '', description: '' };
            setQa({ date: qa.date, rows: qa.rows.concat([row]) });
            setQaErr('');
          }
          function qaRemoveRow(i) {
            var rows = qa.rows.filter(function (r, ri) { return ri !== i; });
            if (rows.length === 0) rows = [qaBaseRow('')];
            setQa({ date: qa.date, rows: rows });
          }
          function qaValidate() {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(qa.date)) return 'Date is required';
            for (var i = 0; i < qa.rows.length; i++) {
              var r = qa.rows[i];
              if (!r.projectId || !r.taskId) return 'Row ' + (i + 1) + ': pick a project and a task';
              if (!HM_RE.test(r.start) || !HM_RE.test(r.end)) return 'Row ' + (i + 1) + ': start/end must be HH:MM (24h)';
              if (r.end <= r.start) return 'Row ' + (i + 1) + ': end must be after start \u2014 same-day rule: split across midnight into two rows';
            }
            return '';
          }
          function qaRowMinutes() {
            var m = 0;
            for (var i = 0; i < qa.rows.length; i++) {
              var r = qa.rows[i];
              if (HM_RE.test(r.start) && HM_RE.test(r.end) && r.end > r.start) {
                var a = r.start.split(':'), b = r.end.split(':');
                m += (parseInt(b[0], 10) * 60 + parseInt(b[1], 10)) - (parseInt(a[0], 10) * 60 + parseInt(a[1], 10));
              }
            }
            return m;
          }
          function submitQuickAdd() {
            var err = qaValidate();
            if (err) { setQaErr(err); return; }
            setQaErr('');
            setBusy(true);
            var bodies = qa.rows.map(function (r) {
              return { projectId: r.projectId, taskId: r.taskId, date: qa.date,
                start: r.start, end: r.end, description: (r.description || '').trim() };
            });
            // Sequential POSTs so a server-side rejection says which row failed.
            var seq = Promise.resolve({});
            var done = 0, totalMin = 0, failMsg = '';
            bodies.forEach(function (body, i) {
              seq = seq.then(function (prev) {
                if (prev && prev.__err) return prev;
                return apiCall('/sessions', { method: 'POST', body: body }).then(function () {
                  return {};
                }).catch(function (e2) {
                  return { __err: (e2 && e2.message ? e2.message : 'add failed') + ' (row ' + (i + 1) + ')' };
                });
              });
            });
            seq.then(function (lastRes) {
              failMsg = (lastRes && lastRes.__err) || '';
              var okBodies = bodies;
              if (failMsg) {
                var m = /row (\d+)/.exec(failMsg);
                if (m) okBodies = bodies.slice(0, parseInt(m[1], 10) - 1);
              }
              void okBodies; void done; void totalMin;
              if (failMsg) showToast(failMsg, false);
              else showToast('Logged ' + String(bodies.length) + ' session' + (bodies.length === 1 ? '' : 's') + ' on ' + qa.date, true);
              setQa({ date: qa.date, rows: [qaBaseRow(bodies.length ? bodies[0].projectId : '')] });
              setQaOpen(false);
              setBusy(false);
              load.current();
            });
          }
          function renderQuickAdd() {
            var rows = qa.rows;
            return h('div', { className: 'ts-qadd' },
              h('div', { className: 'ts-qadd-head', onClick: qaToggle },
                h('span', null, '\uFF0B Add session(s) for a day'),
                h('span', null, qaOpen ? '\u25BE' : '\u25B8')),
              qaOpen ? h('div', { className: 'ts-form', style: { paddingBottom: 0 } },
                h('label', { className: 'ts-field' }, 'Date',
                  h('input', { type: 'date', value: qa.date, onChange: function (e) { qaSetDate(e.target.value); } })),
                h('span', { className: 'ts-qa-sum' },
                  String(rows.length) + ' row' + (rows.length === 1 ? '' : 's') + ' \u00B7 total ' + fmtHM(qaRowMinutes()))) : null,
              qaOpen ? h('div', { className: 'ts-qa-rows' },
                rows.map(function (r, i) {
                  var scoped = tasks.filter(function (x) { return x.projectId === r.projectId; });
                  return h('div', { key: i, className: 'ts-qa-row' },
                    h('label', { className: 'ts-field' }, 'Project',
                      h('select', { value: r.projectId, onChange: function (e) { qaSetRow(i, 'projectId', e.target.value); } },
                        h('option', { value: '' }, 'Project\u2026'),
                        projects.map(function (p) { return h('option', { key: p.id, value: p.id }, p.name); }))),
                    h('label', { className: 'ts-field' }, 'Task',
                      h('select', { value: r.taskId, onChange: function (e) { qaSetRow(i, 'taskId', e.target.value); } },
                        h('option', { value: '' }, 'Task\u2026'),
                        scoped.map(function (x) { return h('option', { key: x.id, value: x.id }, x.title); }))),
                    h('label', { className: 'ts-field' }, 'Start',
                      h('input', { type: 'time', value: r.start, onChange: function (e) { qaSetRow(i, 'start', e.target.value); } })),
                    h('label', { className: 'ts-field' }, 'End',
                      h('input', { type: 'time', value: r.end, onChange: function (e) { qaSetRow(i, 'end', e.target.value); } })),
                    h('label', { className: 'ts-field desc' }, 'Description',
                      h('input', { type: 'text', value: r.description, placeholder: 'What was done (optional)',
                        onChange: function (e) { qaSetRow(i, 'description', e.target.value); } })),
                    rows.length > 1 ? h('button', { className: 'ts-qa-x', type: 'button', title: 'Remove row',
                      onClick: function () { qaRemoveRow(i); } }, '\u2715') : null);
                }),
                qaErr ? h('div', { className: 'ts-err' }, qaErr) : null) : null,
              qaOpen ? h('div', { className: 'ts-qa-foot' },
                h('button', { className: 'ts-btn ghost', type: 'button', onClick: qaAddRow }, '\uFF0B Row'),
                h('div', { style: { marginLeft: 'auto', display: 'flex', gap: 8 } },
                  h('button', { className: 'ts-btn ghost', type: 'button',
                    onClick: function () { setQaOpen(false); setQaErr(''); } }, 'Cancel'),
                  h('button', { className: 'ts-btn', type: 'button', disabled: busy,
                    onClick: submitQuickAdd }, 'Save'))) : null);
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

          function startEdit(s) {
            setEditing({
              id: s.id, projectId: s.projectId, taskId: s.taskId, date: s.date,
              start: hhmmOf(s.start), end: hhmmOf(s.end), note: s.note || '', error: '',
            });
          }
          function submitEdit() {
            if (!editing) return;
            if (!HM_RE.test(editing.start) || !HM_RE.test(editing.end)) { setEditing(Object.assign({}, editing, { error: 'Start/end must be HH:MM (24h)' })); return; }
            if (editing.end <= editing.start) { setEditing(Object.assign({}, editing, { error: 'End must be after start (same-day rule)' })); return; }
            setBusy(true);
            apiCall('/sessions/' + encodeURIComponent(editing.id), {
              method: 'PATCH',
              body: { projectId: editing.projectId, taskId: editing.taskId, date: editing.date, start: editing.start, end: editing.end, note: editing.note },
            })
              .then(function () { showToast('Session updated', true); setEditing(null); })
              .catch(function (err) { setEditing(Object.assign({}, editing, { error: err.message || 'update failed' })); })
              .then(function () { setBusy(false); load.current(); });
          }
          function deleteSessionRow(s) {
            var label = 'Delete this session (' + s.date + ' ' + hhmmOf(s.start) + '–' + hhmmOf(s.end) + ', ' + fmtHM(s.durationMin) + ')?';
            if (!window.confirm(label)) return;
            setBusy(true);
            apiCall('/sessions/' + encodeURIComponent(s.id), { method: 'DELETE' })
              .then(function () { showToast('Session deleted', true); })
              .catch(function (err) { showToast(err.message || 'delete failed'); })
              .then(function () { setBusy(false); load.current(); });
          }

          function renderDurationView() {
            var taskMap = {};
            tasks.forEach(function (x) { taskMap[x.id] = x; });
            var projMap = {};
            projects.forEach(function (p) { projMap[p.id] = p; });
            var rows = closed.map(function (s, i) {
              var t2 = taskMap[s.taskId];
              var p2 = projMap[s.projectId];
              var out = [h('tr', { key: s.id || i },
                h('td', { style: { whiteSpace: 'nowrap' } }, s.date),
                h('td', { style: { whiteSpace: 'nowrap' } },
                  h('span', { className: 'ts-dot-color', style: { background: p2 ? p2.color : '#888' } }),
                  p2 ? p2.name : '—'),
                h('td', null,
                  h('div', { style: { fontWeight: 600 } }, t2 ? t2.title : '(deleted task)'),
                  t2 && t2.description ? h('div', { className: 'ts-muted' }, t2.description) : null,
                  s.note ? h('div', { className: 'ts-muted', style: { fontStyle: 'italic' } }, '¶ ' + s.note) : null),
                h('td', { style: { whiteSpace: 'nowrap' } }, hhmmOf(s.start)),
                h('td', { style: { whiteSpace: 'nowrap' } }, hhmmOf(s.end)),
                h('td', { className: 'ts-num' }, s.durationMin),
                h('td', { style: { whiteSpace: 'nowrap', textAlign: 'right' } },
                  h('button', { className: 'ts-iconbtn', type: 'button', title: 'Edit',
                    onClick: function () { setEditing(editing && editing.id === s.id ? null : s.id ? (function () {
                      return { id: s.id, projectId: s.projectId, taskId: s.taskId, date: s.date, start: hhmmOf(s.start), end: hhmmOf(s.end), note: s.note || '', error: '' };
                    })() : null); } }, '✎'),
                  h('button', { className: 'ts-iconbtn', type: 'button', title: 'Delete',
                    onClick: function () { deleteSessionRow(s); } }, '🗑')))];
              if (editing && editing.id === s.id) {
                out = [out, h('tr', { key: s.id + '/edit' },
                  h('td', { colSpan: 7, style: { padding: 0 } },
                    h('div', { className: 'ts-form' },
                      h('label', { className: 'ts-field' }, 'Project',
                        h('select', { value: editing.projectId, onChange: function (e) {
                          var next = Object.assign({}, editing, { projectId: e.target.value, taskId: '' });
                          var scoped = tasks.filter(function (x) { return x.projectId === e.target.value; });
                          if (scoped.length > 0) next.taskId = scoped[0].id;
                          setEditing(next);
                        } },
                          projects.map(function (p) { return h('option', { key: p.id, value: p.id }, p.name); }))),
                      h('label', { className: 'ts-field' }, 'Task',
                        h('select', { value: editing.taskId, onChange: function (e) { setEditing(Object.assign({}, editing, { taskId: e.target.value })); } },
                          tasks.filter(function (x) { return x.projectId === editing.projectId; }).map(function (x) { return h('option', { key: x.id, value: x.id }, x.title); }))),
                      h('label', { className: 'ts-field' }, 'Date',
                        h('input', { type: 'date', value: editing.date, onChange: function (e) { setEditing(Object.assign({}, editing, { date: e.target.value })); } })),
                      h('label', { className: 'ts-field' }, 'Start',
                        h('input', { type: 'time', value: editing.start, onChange: function (e) { setEditing(Object.assign({}, editing, { start: e.target.value })); } })),
                      h('label', { className: 'ts-field' }, 'End',
                        h('input', { type: 'time', value: editing.end, onChange: function (e) { setEditing(Object.assign({}, editing, { end: e.target.value })); } })),
                      h('label', { className: 'ts-field', style: { flex: '1 1 100%' } }, 'Note',
                        h('input', { type: 'text', value: editing.note, onChange: function (e) { setEditing(Object.assign({}, editing, { note: e.target.value })); } })),
                      editing.error ? h('div', { className: 'ts-err' }, editing.error) : null,
                      h('button', { className: 'ts-btn ghost', type: 'button', onClick: function () { setEditing(null); } }, 'Cancel'),
                      h('button', { className: 'ts-btn', type: 'button', disabled: busy, onClick: submitEdit }, 'Save'))))];
              }
              return out;
            });
            return h('div', { className: 'ts-area' },
              totalsBar(),
              closed.length === 0
                ? h('div', { className: 'ts-empty' }, 'No sessions in this period.')
                : h('table', { className: 'ts-table' },
                    h('thead', null, h('tr', null,
                      h('th', null, 'Date'), h('th', null, 'Project'), h('th', null, 'Task'),
                      h('th', null, 'Start'), h('th', null, 'End'), h('th', { className: 'ts-num' }, 'Min'),
                      h('th', { style: { width: 60 } }, ''))),
                    h('tbody', null, rows)));
          }

          // ================= settings + managers drawer (Task 8) =================
          function saveSettings() {
            if (!settingsForm) return;
            setBusy(true);
            apiCall('/settings', { method: 'PUT', body: settingsForm })
              .then(function () { showToast('Settings saved', true); })
              .catch(function (err) { showToast((err.message || 'save failed') + ' ' + JSON.stringify(err.errors || [])); })
              .then(function () { setBusy(false); load.current(); });
          }
          function settingsField(key, value) {
            var next = Object.assign({}, settingsForm);
            next[key] = value;
            setSettingsForm(next);
          }
          function toggleWorkday(day) {
            var wds = settingsForm.workDays.slice();
            var i = wds.indexOf(day);
            if (i >= 0) wds.splice(i, 1); else wds.push(day);
            wds.sort(function (a, b) { return a - b; });
            settingsField('workDays', wds);
          }
          function notificationPermission() {
            return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
          }
          function requestNotificationPermission() {
            if (typeof Notification === 'undefined') return;
            Notification.requestPermission().then(function () { setTick(function (n) { return n + 1; }); });
          }
          function sendTestNotification() {
            if (typeof Notification === 'undefined') { showToast('Notifications unsupported here'); return; }
            if (Notification.permission !== 'granted') { showToast('Permission not granted — click Grant first'); return; }
            new Notification('dsh-timesheet', { body: 'Test notification — scheduler arrives with Task 9.' });
            showToast('Test notification sent', true);
          }
          function renderSettingsTab() {
            if (!settingsForm) return h('div', { className: 'ts-loading' }, 'Loading…');
            return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 10 } },
              h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } },
                h('label', { className: 'ts-field' }, 'Work window start',
                  h('input', { type: 'time', value: settingsForm.workStart, onChange: function (e) { settingsField('workStart', e.target.value); } })),
                h('label', { className: 'ts-field' }, 'end',
                  h('input', { type: 'time', value: settingsForm.workEnd, onChange: function (e) { settingsField('workEnd', e.target.value); } })),
                h('label', { className: 'ts-field' }, 'Day minutes',
                  h('input', { type: 'number', min: 60, max: 1440, value: settingsForm.dayMinutes,
                    onChange: function (e) { settingsField('dayMinutes', parseInt(e.target.value, 10)); } })),
                h('label', { className: 'ts-field' }, 'Reminder every (min)',
                  h('input', { type: 'number', min: 5, max: 240, value: settingsForm.reminderIntervalMin,
                    onChange: function (e) { settingsField('reminderIntervalMin', parseInt(e.target.value, 10)); } }))),
              h('div', { className: 'ts-field' }, 'Workdays',
                h('div', { className: 'ts-checkrow' }, WEEKDAY_LABELS.map(function (wd) {
                  return h('label', { key: wd[1] },
                    h('input', { type: 'checkbox', checked: settingsForm.workDays.indexOf(wd[1]) >= 0,
                      onChange: function () { toggleWorkday(wd[1]); } }), wd[0]);
                }))),
              h('div', { className: 'ts-checkrow' },
                h('label', null,
                  h('input', { type: 'checkbox', checked: !!settingsForm.statusTickEnabled,
                    onChange: function (e) { settingsField('statusTickEnabled', e.target.checked); } }), 'Status tick while timer open'),
                h('label', null,
                  h('input', { type: 'checkbox', checked: !!settingsForm.remindersEnabled,
                    onChange: function (e) { settingsField('remindersEnabled', e.target.checked); } }), 'Idle reminder (nothing logged today)')),
              h('div', { className: 'ts-perm' },
                'Notifications: ' + notificationPermission(),
                notificationPermission() === 'default'
                  ? h('button', { className: 'ts-btn ghost', type: 'button', onClick: requestNotificationPermission }, 'Grant')
                  : null,
                h('button', { className: 'ts-btn ghost', type: 'button', onClick: sendTestNotification }, 'Send test')),
              notificationPermission() === 'denied'
                ? h('div', { className: 'ts-err' }, 'Notifications blocked — enable them in the browser site settings, then reload.')
                : null,
              h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: 8 } },
                h('button', { className: 'ts-btn', type: 'button', disabled: busy, onClick: saveSettings }, 'Save settings')));
          }
          function createProject() {
            if (!npForm) return;
            var name = (npForm.name || '').trim();
            if (!name) { showToast('Project name is required'); return; }
            setBusy(true);
            apiCall('/projects', { method: 'POST', body: { name: name, color: npForm.color, claim: (npForm.claim || '').trim(), availabilityPct: parseInt(npForm.availabilityPct, 10) } })
              .then(function () { showToast('Project created', true); setNpForm({ name: '', color: SWATCHES[0], claim: '', availabilityPct: '100' }); })
              .catch(function (err) { showToast((err.message || 'create failed') + ' ' + JSON.stringify(err.errors || [])); })
              .then(function () { setBusy(false); load.current(); });
          }
          function saveProjectEdit() {
            if (!editProject) return;
            var name = (editProject.name || '').trim();
            if (!name) { showToast('Project name is required'); return; }
            setBusy(true);
            apiCall('/projects/' + encodeURIComponent(editProject.id), { method: 'PATCH',
              body: { name: name, color: editProject.color, claim: (editProject.claim || '').trim(), availabilityPct: parseInt(editProject.availabilityPct, 10) } })
              .then(function () { showToast('Project updated', true); setEditProject(null); })
              .catch(function (err) { showToast((err.message || 'update failed') + ' ' + JSON.stringify(err.errors || [])); })
              .then(function () { setBusy(false); load.current(); });
          }
          function deleteProjectConfirm(p) {
            var tasksN = tasks.filter(function (x) { return x.projectId === p.id; }).length;
            if (!window.confirm('Delete project “' + p.name + '” with ' + tasksN + ' task(s) and all their sessions?')) return;
            setBusy(true);
            apiCall('/projects/' + encodeURIComponent(p.id), { method: 'DELETE' })
              .then(function (res) { showToast('Deleted project (' + (res.sessions || 0) + ' sessions, ' + (res.minutes || 0) + ' min)', true); })
              .catch(function (err) { showToast((err.message || 'delete failed') + (err.guidance ? ' — ' + err.guidance : '')); })
              .then(function () { setBusy(false); load.current(); });
          }
          function renderProjectsTab() {
            return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 10 } },
              h('div', { className: 'ts-table-wrap' },
                h('table', { className: 'ts-table' },
                  h('thead', null, h('tr', null,
                    h('th', null, 'Project'), h('th', null, 'Claim'), h('th', { className: 'ts-num' }, 'Avail%'), h('th', { style: { width: 60 } }, ''))),
                  h('tbody', null, projects.map(function (p) {
                    return h('tr', { key: p.id },
                      h('td', null, h('span', { className: 'ts-dot-color', style: { background: p.color } }), p.name),
                      h('td', null, p.claim || '—'),
                      h('td', { className: 'ts-num' }, p.availabilityPct),
                      h('td', { style: { textAlign: 'right', whiteSpace: 'nowrap' } },
                        h('button', { className: 'ts-iconbtn', type: 'button', title: 'Edit',
                          onClick: function () { setEditProject({ id: p.id, name: p.name, color: p.color, claim: p.claim, availabilityPct: String(p.availabilityPct) }); setNpForm(null); } }, '✎'),
                        h('button', { className: 'ts-iconbtn', type: 'button', title: 'Delete',
                          onClick: function () { deleteProjectConfirm(p); } }, '🗑')));
                  })))),
              editProject ? h('div', { className: 'ts-form', style: { border: '1px solid var(--dsw-alias-border-primary,#33333f)', borderRadius: 10 } },
                h('div', { style: { width: '100%', fontWeight: 700, fontSize: '11px', textTransform: 'uppercase' } }, 'Edit project'),
                h('label', { className: 'ts-field' }, 'Name',
                  h('input', { value: editProject.name, onChange: function (e) { setEditProject(Object.assign({}, editProject, { name: e.target.value })); } })),
                h('label', { className: 'ts-field' }, 'Claim',
                  h('input', { value: editProject.claim || '', onChange: function (e) { setEditProject(Object.assign({}, editProject, { claim: e.target.value })); } })),
                h('label', { className: 'ts-field' }, 'Availability %',
                  h('input', { type: 'number', min: 1, max: 100, value: editProject.availabilityPct,
                    onChange: function (e) { setEditProject(Object.assign({}, editProject, { availabilityPct: e.target.value })); } })),
                h('div', { style: { width: '100%', display: 'flex', gap: 6 } }, SWATCHES.map(function (c) {
                  return h('button', { key: c, type: 'button', className: 'ts-swatch' + (editProject.color === c ? ' on' : ''),
                    style: { background: c }, onClick: function () { setEditProject(Object.assign({}, editProject, { color: c })); } });
                })),
                h('button', { className: 'ts-btn ghost', type: 'button', onClick: function () { setEditProject(null); } }, 'Cancel'),
                h('button', { className: 'ts-btn', type: 'button', disabled: busy, onClick: saveProjectEdit }, 'Save'))
              : null,
              npForm ? h('div', { className: 'ts-form', style: { border: '1px solid var(--dsw-alias-border-primary,#33333f)', borderRadius: 10 } },
                h('div', { style: { width: '100%', fontWeight: 700, fontSize: '11px', textTransform: 'uppercase' } }, 'New project'),
                h('label', { className: 'ts-field' }, 'Name',
                  h('input', { value: npForm.name, onChange: function (e) { setNpForm(Object.assign({}, npForm, { name: e.target.value })); } })),
                h('label', { className: 'ts-field' }, 'Claim',
                  h('input', { value: npForm.claim, onChange: function (e) { setNpForm(Object.assign({}, npForm, { claim: e.target.value })); } })),
                h('label', { className: 'ts-field' }, 'Availability %',
                  h('input', { type: 'number', min: 1, max: 100, value: npForm.availabilityPct,
                    onChange: function (e) { setNpForm(Object.assign({}, npForm, { availabilityPct: e.target.value })); } })),
                h('div', { style: { width: '100%', display: 'flex', gap: 6 } }, SWATCHES.map(function (c) {
                  return h('button', { key: c, type: 'button', className: 'ts-swatch' + (npForm.color === c ? ' on' : ''),
                    style: { background: c }, onClick: function () { setNpForm(Object.assign({}, npForm, { color: c })); } });
                })),
                h('button', { className: 'ts-btn ghost', type: 'button', onClick: function () { setNpForm(null); } }, 'Cancel'),
                h('button', { className: 'ts-btn', type: 'button', disabled: busy, onClick: createProject }, 'Create'))
              : null,
              !npForm && !editProject ? h('button', { className: 'ts-btn ghost', type: 'button',
                onClick: function () { setNpForm({ name: '', color: SWATCHES[0], claim: '', availabilityPct: '100' }); setEditProject(null); } }, '＋ New project') : null);
          }
          function createTaskM() {
            if (!ntmForm) return;
            var title = (ntmForm.title || '').trim();
            if (!ntmForm.projectId) { showToast('Pick a project'); return; }
            if (!title) { showToast('Task title is required'); return; }
            setBusy(true);
            apiCall('/tasks', { method: 'POST', body: { projectId: ntmForm.projectId, title: title, description: (ntmForm.description || '').trim() } })
              .then(function () { showToast('Task created', true); setNtmForm(Object.assign({}, ntmForm, { title: '', description: '' })); })
              .catch(function (err) { showToast(err.message || 'create failed'); })
              .then(function () { setBusy(false); load.current(); });
          }
          function saveTaskEdit() {
            if (!editTask) return;
            var title = (editTask.title || '').trim();
            if (!title) { showToast('Task title is required'); return; }
            setBusy(true);
            apiCall('/tasks/' + encodeURIComponent(editTask.id), { method: 'PATCH',
              body: { title: title, description: (editTask.description || '').trim() } })
              .then(function () { showToast('Task updated', true); setEditTask(null); })
              .catch(function (err) { showToast(err.message || 'update failed'); })
              .then(function () { setBusy(false); load.current(); });
          }
          function deleteTaskConfirm(t2) {
            var sessionsN = t2.sessionCount;
            if (!window.confirm('Delete task “' + t2.title + '”' + (sessionsN ? ' with ' + sessionsN + ' session(s)?' : '?'))) return;
            setBusy(true);
            apiCall('/tasks/' + encodeURIComponent(t2.id), { method: 'DELETE' })
              .then(function () { showToast('Task deleted', true); })
              .catch(function (err) { showToast(err.message || 'delete failed'); })
              .then(function () { setBusy(false); load.current(); });
          }
          function renderTasksTab() {
            var byProj = {};
            tasks.forEach(function (x) { (byProj[x.projectId] = byProj[x.projectId] || []).push(x); });
            return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 10 } },
              projects.map(function (p) {
                var ts = byProj[p.id] || [];
                return ts.length === 0 ? null : h('div', { key: p.id },
                  h('div', { style: { fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', padding: '4px 0' } },
                    h('span', { className: 'ts-dot-color', style: { background: p.color } }), p.name),
                  h('table', { className: 'ts-table' },
                    h('tbody', null, ts.map(function (x) {
                      return h('tr', { key: x.id },
                        h('td', null, h('div', { style: { fontWeight: 600 } }, x.title),
                          x.description ? h('div', { className: 'ts-muted' }, x.description) : null),
                        h('td', { style: { textAlign: 'right', whiteSpace: 'nowrap' } },
                          h('button', { className: 'ts-iconbtn', type: 'button', title: 'Edit',
                            onClick: function () { setEditTask({ id: x.id, title: x.title, description: x.description || '' }); setNtmForm(null); } }, '✎'),
                          h('button', { className: 'ts-iconbtn', type: 'button', title: 'Delete',
                            onClick: function () { deleteTaskConfirm(x); } }, '🗑')));
                    }))));
              }),
              editTask ? h('div', { className: 'ts-form', style: { border: '1px solid var(--dsw-alias-border-primary,#33333f)', borderRadius: 10 } },
                h('div', { style: { width: '100%', fontWeight: 700, fontSize: '11px', textTransform: 'uppercase' } }, 'Edit task'),
                h('label', { className: 'ts-field', style: { flex: '1 1 100%' } }, 'Title',
                  h('input', { value: editTask.title, onChange: function (e) { setEditTask(Object.assign({}, editTask, { title: e.target.value })); } })),
                h('label', { className: 'ts-field', style: { flex: '1 1 100%' } }, 'Description',
                  h('input', { value: editTask.description, onChange: function (e) { setEditTask(Object.assign({}, editTask, { description: e.target.value })); } })),
                h('button', { className: 'ts-btn ghost', type: 'button', onClick: function () { setEditTask(null); } }, 'Cancel'),
                h('button', { className: 'ts-btn', type: 'button', disabled: busy, onClick: saveTaskEdit }, 'Save'))
              : null,
              ntmForm && !editTask ? h('div', { className: 'ts-form', style: { border: '1px solid var(--dsw-alias-border-primary,#33333f)', borderRadius: 10 } },
                h('div', { style: { width: '100%', fontWeight: 700, fontSize: '11px', textTransform: 'uppercase' } }, 'New task'),
                h('label', { className: 'ts-field', style: { flex: '1 1 100%' } }, 'Project',
                  h('select', { value: ntmForm.projectId, onChange: function (e) { setNtmForm(Object.assign({}, ntmForm, { projectId: e.target.value })); } },
                    h('option', { value: '' }, 'Project…'),
                    projects.map(function (p) { return h('option', { key: p.id, value: p.id }, p.name); }))),
                h('label', { className: 'ts-field', style: { flex: '1 1 100%' } }, 'Title',
                  h('input', { value: ntmForm.title, onChange: function (e) { setNtmForm(Object.assign({}, ntmForm, { title: e.target.value })); } })),
                h('label', { className: 'ts-field', style: { flex: '1 1 100%' } }, 'Description',
                  h('input', { value: ntmForm.description, onChange: function (e) { setNtmForm(Object.assign({}, ntmForm, { description: e.target.value })); } })),
                h('button', { className: 'ts-btn ghost', type: 'button', onClick: function () { setNtmForm(null); } }, 'Cancel'),
                h('button', { className: 'ts-btn', type: 'button', disabled: busy, onClick: createTaskM }, 'Create'))
              : null,
              !ntmForm && !editTask && projects.length > 0 ? h('button', { className: 'ts-btn ghost', type: 'button',
                onClick: function () { setNtmForm({ projectId: projects[0].id, title: '', description: '' }); setEditTask(null); } }, '＋ New task') : null);
          }
          function renderDrawer() {
            var tabs = [{ id: 'settings', label: 'Settings' }, { id: 'projects', label: 'Projects' }, { id: 'tasks', label: 'Tasks' }];
            return h('div', { className: 'ts-scrim', onClick: function () { setSettingsOpen(false); } },
              h('div', { className: 'ts-drawer', onClick: function (e) { e.stopPropagation(); } },
                h('div', { className: 'ts-drawer-head' },
                  h('h3', null, 'Settings'),
                  h('button', { className: 'ts-iconbtn', type: 'button', onClick: function () { setSettingsOpen(false); } }, '✕')),
                h('div', { className: 'ts-seg' }, tabs.map(function (tb) {
                  return h('button', { key: tb.id, type: 'button', className: drawerTab === tb.id ? 'on' : '',
                    onClick: function () { setDrawerTab(tb.id); } }, tb.label);
                })),
                drawerTab === 'settings' ? renderSettingsTab()
                  : drawerTab === 'projects' ? renderProjectsTab()
                  : renderTasksTab()));
          }
          function renderConfirmModal() {
            if (!confirmStart) return null;
            var sp = projects.find(function (p) { return p.id === openSession.projectId; });
            var st = tasks.find(function (x) { return x.id === openSession.taskId; });
            var elapsed = fmtElapsed((Date.now() + cache.skewMs) - Date.parse(openSession.start));
            return h('div', { className: 'ts-scrim center', onClick: function () { setConfirmStart(null); } },
              h('div', { className: 'ts-modal-card', onClick: function (e) { e.stopPropagation(); } },
                h('div', { style: { fontWeight: 700 } }, 'Stop the running timer first?'),
                h('div', { style: { fontSize: '12px', opacity: .85 } },
                  'Running: ' + (sp ? sp.name : '—') + ' · ' + (st ? st.title : '—') + ' — ' + elapsed),
                h('textarea', { style: { minHeight: 52 }, placeholder: 'Note for the running session (optional)',
                  value: confirmNote, onChange: function (e) { setConfirmNote(e.target.value); } }),
                h('div', { className: 'ts-pop-actions' },
                  h('button', { className: 'ts-btn ghost', type: 'button', onClick: function () { setConfirmStart(null); } }, 'Cancel'),
                  h('button', { className: 'ts-btn', type: 'button', disabled: busy, onClick: confirmStopAndStart }, 'Stop & start new'))));
          }

          return h('div', { className: 'ts-panel' },
            h('style', null, CSS),
            toast ? h('div', { className: 'ts-toast' + (toastOk ? ' ok' : '') }, toast) : null,
            renderHeader(),
            state ? renderTimerStrip() : h('div', { className: 'ts-loading' }, 'Loading…'),
            renderViewBar(),
            renderPeriodBar(),
            renderQuickAdd(),
            !state || !sessionsData
              ? h('div', { className: 'ts-loading' }, 'Loading…')
              : view === 'projects' ? renderProjectsView()
              : view === 'tasks' ? renderTasksView()
              : renderDurationView(),
            settingsOpen ? renderDrawer() : null,
            renderConfirmModal(),
            h('div', { style: { fontSize: '10.5px', opacity: .45, textAlign: 'center' } },
              'dsh-timesheet v0.1.0'));
        }

        disposals.push(ctx.effect(function () {
          // LocaleRuntime.register(ns, localeOrDicts, dict): an object 2nd arg is
          // read as a {locale: dict} map, so the flat COPY nests under 'en'.
          return ctx.locale.register(NS, { en: COPY });
        }, 'timesheet.locale'));

        disposals.push(ctx.effect(function () {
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
        }, 'timesheet.type'));

        disposals.push(ctx.effect(function () {
          return ctx.slots.inject('sidebar.right.pane.tab', function () {
            return ctx.slots.register({
              name: 'sidebar.right.pane.tab',
              key: TAB_ID,
              locale: NS,
              inject: function () { return {}; },
            }, TimesheetBody);
          });
        }, 'timesheet.body'));

        return disposals;
      };
      return exports;
    },
  });
})();
