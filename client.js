/**
 * dsh-timesheet — Client half: the "Timesheet" right-sidebar tab (DESIGN §8.2).
 *
 * Plain ES5 inside the window.__ModuleLoader__ factory (same conventions as
 * dsh-doc-workflow's client): React via require('react'), no JSX, styles are
 * a component-local <style> element (unmount removes it, document.head is
 * never touched). Data comes from the bundle's REST API under
 * /api/timesheet: /state + /sessions polled every 5 s (revalidation), the
 * live timer ticks every second from the open session's start stamp, and all
 * mutations are POSTs through the same apiCall() helper; error envelopes
 * surface as a toast banner.
 *
 * v0.2 layout (design system generated with ui-ux-pro-max: Flat style, teal
 * primary #0D9488 + orange #EA580C for over-budget, single accent, tabular
 * numerals, 150-200ms effects, SVG icons, focus rings, reduced-motion):
 *   header (brand + export/refresh/gear icons)
 *   toolbar  [Projects|Tasks|Duration] + [Day|Week|Month] + ‹ label ›
 *   metrics  big total + budget bar (the "are we on track?" answer, leads)
 *   LOG card — one flow, no clock fields: project+task pickers (remembered),
 *            Start (green pill) / live elapsed + Stop, duration chips
 *            +30m/+1h/+2h/+4h (+custom min) that ACCUMULATE into a visible
 *            total (30m+1h → 1h30m, tokens removable), optional note, Save.
 *   data area with the three read views (Duration rows show date + total,
 *            not clock times; edit takes date + minutes).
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
      var Frag = React.Fragment;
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
      var VERSION = '0.3.0';

      var VIEWS = [
        { id: 'projects', label: 'Projects' },
        { id: 'tasks', label: 'Tasks' },
        { id: 'sessions', label: 'Sessions' },
      ];
      var PERIODS = [
        { id: 'day', label: 'Day' },
        { id: 'week', label: 'Week' },
        { id: 'month', label: 'Month' },
      ];
      var DUR_CHIPS = [
        { label: '30m', min: 30 },
        { label: '1h', min: 60 },
        { label: '2h', min: 120 },
        { label: '4h', min: 240 },
      ];

      var COPY = {
        title: 'Timesheet',
        'guide.title': 'Timesheet',
        'guide.desc': 'Consuntivare l’orario di lavoro: progetti, task (anche globali) e durate, export CSV/XLSX aggregato per giorno e task.',
      };

      var CSS = `
.ts-panel{--ts-accent:#0D9488;--ts-accent-strong:#0f766e;--ts-cta:#0D9488;--ts-danger:#DC2626;--ts-warn:#EA580C;
--ts-line:color-mix(in srgb,currentColor 20%,transparent);--ts-sep:color-mix(in srgb,currentColor 11%,transparent);
--ts-fill:color-mix(in srgb,currentColor 6%,transparent);--ts-fill2:color-mix(in srgb,currentColor 11%,transparent);
--ts-tint:color-mix(in srgb,var(--ts-accent) 10%,transparent);
font:13px/1.45 var(--dsw-font-sans,system-ui,-apple-system,'Segoe UI',sans-serif);
color:var(--dsw-alias-text-primary,#e8e8ef);background:var(--dsw-specific-sidebar-fill,#16161d);
height:100%;max-height:100%;overflow-y:auto;padding:0 14px 18px;display:flex;flex-direction:column;gap:10px;
box-sizing:border-box;position:relative;scrollbar-gutter:stable;}
.ts-panel *{box-sizing:border-box}
.ts-panel :focus-visible{outline:2px solid var(--ts-accent);outline-offset:1px;border-radius:6px}
.ts-top{position:sticky;top:0;z-index:30;background:var(--dsw-specific-sidebar-fill,#16161d);
margin:0 -14px;padding:10px 14px 8px;display:flex;flex-direction:column;gap:7px;
border-bottom:1px solid var(--ts-sep)}
.ts-head{display:flex;align-items:center;justify-content:space-between;gap:8px}
.ts-brand{display:flex;align-items:center;gap:6px;font-size:12px;font-weight:700;letter-spacing:.4px;opacity:.85}
.ts-brand svg{flex:0 0 auto;color:var(--ts-accent)}
.ts-actions{display:flex;align-items:center;gap:2px}
.ts-iconbtn{appearance:none;border:0;background:transparent;color:inherit;cursor:pointer;font-size:12px;
padding:5px;border-radius:7px;display:inline-flex;align-items:center;justify-content:center;transition:background .15s}
.ts-iconbtn:hover{background:var(--ts-fill2)}
.ts-iconbtn:disabled{opacity:.4;cursor:not-allowed}
.ts-toolbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.ts-seg{display:flex;border:1px solid var(--ts-line);border-radius:9px;overflow:hidden;background:transparent;padding:1px}
.ts-seg.view{flex:1 1 170px}
.ts-seg button{flex:1;appearance:none;border:0;background:transparent;color:inherit;font:inherit;font-weight:600;
padding:5px 8px;font-size:12px;cursor:pointer;border-radius:8px;transition:background .15s,color .15s;white-space:nowrap}
.ts-seg button.on{background:var(--ts-accent);color:#fff;font-weight:700}
.ts-nav{display:flex;align-items:center;gap:4px;margin-left:auto}
.ts-nav button{appearance:none;border:1px solid var(--ts-line);background:transparent;color:inherit;
border-radius:7px;width:24px;height:24px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;transition:background .15s}
.ts-nav button:hover{background:var(--ts-fill2)}
.ts-range-label{font-weight:600;font-size:12px;min-width:96px;max-width:150px;text-align:center;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ts-metrics{background:var(--ts-fill);border:1px solid var(--ts-sep);border-radius:12px;padding:9px 12px;display:flex;flex-direction:column;gap:6px}
.ts-metrics-row{display:flex;align-items:baseline;gap:10px}
.ts-metric-big{font-size:22px;font-weight:800;font-variant-numeric:tabular-nums;letter-spacing:.3px;color:var(--ts-accent)}
.ts-metric-sub{font-size:11.5px;opacity:.7;font-weight:600}
.ts-metric-avail{margin-left:auto;font-size:12px;font-weight:700;font-variant-numeric:tabular-nums}
.ts-bar{height:6px;border-radius:99px;background:var(--ts-fill2);overflow:hidden}
.ts-bar-fill{height:100%;border-radius:99px;background:var(--ts-accent);transition:width .25s ease}
.ts-bar-fill.over{background:var(--ts-warn)}
.ts-cap{display:flex;justify-content:space-between;font-size:10.5px;opacity:.6;font-weight:600}
/* ---- LOG card ---- */
.ts-log{border:1px solid var(--ts-sep);border-radius:12px;display:flex;flex-direction:column}
.ts-log-sel{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:9px 12px}
.ts-log-sel.running{background:var(--ts-tint);border-bottom:1px solid var(--ts-sep)}
.ts-select{flex:1 1 110px;min-width:96px;appearance:none;border:1px solid var(--ts-line);
border-radius:8px;padding:6px 8px;background:transparent;color:inherit;font:inherit;max-width:42%;transition:border-color .15s}
.ts-select:hover{border-color:color-mix(in srgb,currentColor 30%,transparent)}
.ts-btn{appearance:none;border:0;border-radius:8px;padding:7px 14px;font:inherit;font-weight:700;cursor:pointer;
background:var(--ts-accent);color:#fff;display:inline-flex;align-items:center;gap:6px;
transition:filter .15s,transform .06s,opacity .15s}
.ts-btn:hover{filter:brightness(1.08)}
.ts-btn:active{transform:translateY(1px)}
.ts-btn:disabled{opacity:.45;cursor:not-allowed;transform:none;filter:none}
.ts-btn.start{background:var(--ts-cta);padding:7px 18px}
.ts-btn.stop{background:var(--ts-danger)}
.ts-btn.ghost{background:transparent;color:inherit;border:1px solid var(--ts-line)}
.ts-btn.ghost:hover{background:var(--ts-fill);filter:none}
.ts-running{display:flex;align-items:center;gap:8px;min-width:0}
.ts-dot{width:9px;height:9px;border-radius:50%;background:var(--ts-accent);animation:ts-pulse 1.2s ease-in-out infinite;flex:0 0 auto}
@keyframes ts-pulse{0%,100%{opacity:1}50%{opacity:.35}}
.ts-ctx-label{font-weight:700;display:flex;align-items:center;gap:6px;min-width:0}
.ts-ctx-label>span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ts-ctx-task{opacity:.75;font-size:11.5px;max-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ts-elapsed{font-variant-numeric:tabular-nums;font-size:19px;font-weight:800;letter-spacing:.4px}
.ts-log-add{border-top:1px solid var(--ts-sep);padding:8px 12px;display:flex;flex-direction:column;gap:7px}
.ts-add-label{font-size:10.5px;font-weight:700;text-transform:uppercase;letter-spacing:.6px;opacity:.65;
display:flex;align-items:center;gap:6px}
.ts-add-label b{color:var(--ts-accent);text-transform:none;letter-spacing:0;font-size:11px;
max-width:170px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ts-chips{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.ts-dchip{appearance:none;border:1px solid var(--ts-line);background:var(--ts-fill);color:inherit;border-radius:9px;
font:inherit;font-size:13px;font-weight:800;padding:6px 0;min-width:52px;cursor:pointer;
transition:background .15s,border-color .15s,transform .06s}
.ts-dchip:hover{background:var(--ts-tint);border-color:var(--ts-accent)}
.ts-dchip:active{transform:translateY(1px)}
.ts-custom{display:flex;align-items:center;gap:4px}
.ts-custom input{width:56px;border:1px solid var(--ts-line);border-radius:8px;padding:5px 6px;background:transparent;
color:inherit;font:inherit;font-size:12px;font-variant-numeric:tabular-nums}
.ts-tokens{display:flex;align-items:center;gap:5px;flex-wrap:wrap}
.ts-token{display:inline-flex;align-items:center;gap:4px;border:1px solid color-mix(in srgb,var(--ts-accent) 45%,transparent);
background:var(--ts-tint);border-radius:99px;padding:2px 6px 2px 9px;font-size:11px;font-weight:700;font-variant-numeric:tabular-nums}
.ts-token button{appearance:none;border:0;background:transparent;color:inherit;cursor:pointer;padding:1px 3px;
border-radius:5px;display:inline-flex;opacity:.65;transition:opacity .15s,background .15s}
.ts-token button:hover{opacity:1;background:color-mix(in srgb,var(--ts-danger) 20%,transparent);color:var(--ts-danger)}
.ts-total{margin-left:auto;font-size:13px;font-weight:800;font-variant-numeric:tabular-nums;white-space:nowrap}
.ts-total .lbl{font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.6px;opacity:.6;margin-right:4px}
.ts-log-foot{border-top:1px solid var(--ts-sep);padding:8px 12px;display:flex;align-items:flex-end;gap:8px;flex-wrap:wrap}
.ts-field{display:flex;flex-direction:column;gap:3px;font-size:10.5px;font-weight:700;opacity:.85;letter-spacing:.2px}
.ts-field input,.ts-field select,.ts-field textarea{font:inherit;font-size:12.5px;padding:5px 7px;border-radius:7px;
border:1px solid var(--ts-line);background:transparent;color:inherit;max-width:100%;transition:border-color .15s}
.ts-field input:focus,.ts-field select:focus,.ts-field textarea:focus{border-color:var(--ts-accent)}
.ts-err{color:var(--ts-danger);font-size:11px;font-weight:600;width:100%}
.ts-pop{position:relative}
.ts-popover{position:absolute;right:0;top:calc(100% + 6px);z-index:40;width:250px;border:1px solid var(--ts-line);
border-radius:10px;background:var(--dsw-alias-surface-primary,#1b1b23);color:var(--dsw-alias-text-primary,#e8e8ef);
padding:10px;box-shadow:0 10px 28px rgba(0,0,0,.45);animation:ts-rise .15s ease}
@keyframes ts-rise{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}
.ts-popover textarea{width:100%;min-height:64px;resize:vertical;border:1px solid var(--ts-line);
border-radius:8px;background:transparent;color:inherit;font:inherit;padding:6px 8px}
.ts-popover input{width:100%;border:1px solid var(--ts-line);border-radius:7px;background:transparent;color:inherit;font:inherit;padding:5px 7px;font-size:12.5px}
.ts-pop-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:8px}
.ts-pop-item{display:flex;align-items:center;gap:7px;width:100%;text-align:left;appearance:none;border:0;background:transparent;color:inherit;font:inherit;font-size:12px;padding:6px 8px;border-radius:7px;cursor:pointer;transition:background .15s}
.ts-pop-item:hover{background:var(--ts-fill2)}
.ts-toast{position:sticky;bottom:12px;align-self:center;z-index:60;max-width:88%;padding:8px 16px;border-radius:10px;
font-size:12.5px;font-weight:600;background:var(--ts-danger);color:#fff;box-shadow:0 8px 22px rgba(0,0,0,.45);animation:ts-rise .15s ease}
.ts-toast.ok{background:var(--ts-accent-strong)}
.ts-area{display:flex;flex-direction:column}
.ts-table{width:100%;border-collapse:collapse;font-size:12.5px}
.ts-table th{text-align:left;font-size:10.5px;text-transform:uppercase;letter-spacing:.5px;opacity:.6;
padding:6px 10px;border-bottom:1px solid var(--ts-sep);white-space:nowrap;background:transparent}
.ts-table td{padding:6px 10px;border-bottom:1px solid var(--ts-sep);vertical-align:top}
.ts-table tr:last-child td{border-bottom:0}
.ts-table tbody tr{transition:background .15s}
.ts-table tr.ts-clickable{cursor:pointer}
.ts-table tr.ts-clickable:hover td{background:var(--ts-fill)}
.ts-num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap;font-weight:700}
.ts-muted{opacity:.6;font-size:11px;max-width:240px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ts-chev{display:inline-flex;width:16px;justify-content:center;cursor:pointer;user-select:none;border-radius:5px;transition:background .15s;padding:1px}
.ts-chev:hover{background:var(--ts-fill2)}
.ts-dot-color{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:7px;vertical-align:baseline;flex:0 0 auto;border:1px solid rgba(0,0,0,.15)}
.ts-empty{padding:22px 12px;text-align:center;opacity:.65;font-size:12.5px}
.ts-skel{display:flex;flex-direction:column;gap:8px;padding:12px 4px}
.ts-skel i{display:block;height:12px;border-radius:6px;background:linear-gradient(90deg,var(--ts-fill) 25%,var(--ts-fill2) 50%,var(--ts-fill) 75%);
background-size:200% 100%;animation:ts-shimmer 1.1s linear infinite}
.ts-skel i:nth-child(2){width:82%}.ts-skel i:nth-child(3){width:64%}.ts-skel i:nth-child(4){width:76%}
@keyframes ts-shimmer{0%{background-position:120% 0}100%{background-position:-40% 0}}
.ts-scrim{position:absolute;inset:0;z-index:50;background:rgba(8,8,12,.5);display:flex;justify-content:flex-end}
.ts-scrim.center{justify-content:center}
.ts-drawer{width:min(92%,340px);height:100%;overflow-y:auto;background:var(--dsw-specific-sidebar-fill,#18181f);
border-left:1px solid var(--ts-line);padding:12px;display:flex;flex-direction:column;gap:10px;animation:ts-slide .15s ease}
@keyframes ts-slide{from{transform:translateX(24px);opacity:.6}to{transform:none;opacity:1}}
.ts-drawer-head{display:flex;align-items:center;justify-content:space-between}
.ts-modal-card{width:min(88%,310px);margin-top:14vh;background:var(--dsw-alias-surface-primary,#1b1b23);
color:var(--dsw-alias-text-primary,#e8e8ef);border:1px solid var(--ts-line);border-radius:12px;padding:14px;
display:flex;flex-direction:column;gap:10px;max-height:72vh;overflow-y:auto;animation:ts-rise .15s ease}
.ts-modal-card textarea{border:1px solid var(--ts-line);border-radius:8px;background:transparent;color:inherit;font:inherit;padding:6px 8px;resize:vertical}
.ts-swatch{width:22px;height:22px;border-radius:50%;border:2px solid transparent;cursor:pointer;padding:0;appearance:none;transition:transform .1s}
.ts-swatch:hover{transform:scale(1.12)}
.ts-swatch.on{border-color:var(--dsw-alias-text-primary,#fff);box-shadow:0 0 0 2px var(--ts-accent)}
.ts-checkrow{display:flex;gap:4px;flex-wrap:wrap}
.ts-checkrow label{display:flex;align-items:center;gap:4px;font-size:11px;font-weight:600;border:1px solid var(--ts-line);border-radius:7px;padding:4px 7px;cursor:pointer;transition:background .15s}
.ts-checkrow label:hover{background:var(--ts-fill)}
.ts-perm{font-size:11.5px;opacity:.8;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.ts-form{display:flex;flex-wrap:wrap;gap:8px;padding:10px 12px;align-items:flex-end}
.ts-vfooter{font-size:10px;opacity:.4;text-align:center;display:flex;justify-content:center;gap:10px;flex-wrap:wrap}
.ts-vfooter kbd{font:inherit;font-size:9.5px;border:1px solid var(--ts-line);border-bottom-width:2px;border-radius:4px;padding:0 4px;background:var(--ts-fill)}
@media (prefers-reduced-motion:reduce){.ts-panel *,.ts-panel *::before,.ts-panel *::after{animation-duration:.01ms !important;animation-iteration-count:1 !important;transition-duration:.01ms !important}}
`;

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
        if (hh === 0 && mm === 0) return '0m';
        if (hh === 0) return mm + 'm';
        if (mm === 0) return hh + 'h';
        return hh + 'h ' + mm + 'm';
      }

      function fmtElapsed(ms) {
        var s = Math.max(0, Math.floor(ms / 1000));
        var hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60;
        return pad2(hh) + ':' + pad2(mm) + ':' + pad2(ss);
      }

      function todayRefLocal() {
        var d = new Date();
        return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
      }

      var MONTH_RE2 = /^(\d{4})-(\d{2})$/;
      /** Convert the running ref when the user switches Day/Week/Month. */
      function refForPeriod(newPeriod, curRef) {
        var t = todayRefLocal();
        if (newPeriod === 'month') {
          var mm = MONTH_RE2.exec(curRef);
          if (mm) return curRef;
          return t.slice(0, 7);
        }
        if (/^\d{4}-\d{2}-\d{2}$/.test(curRef)) return curRef;
        var m2 = MONTH_RE2.exec(curRef);
        if (m2) return (m2[1] + '-' + m2[2]) === t.slice(0, 7) ? t : m2[1] + '-' + m2[2] + '-01';
        return t;
      }

      function hhmmOf(iso) {
        var m = /^\d{4}-\d{2}-\d{2}T(\d{2}:\d{2})/.exec(iso || '');
        return m ? m[1] : '';
      }

      function startDownload(path) {
        var a = document.createElement('a');
        a.href = API + path;
        a.download = '';
        document.body.appendChild(a);
        a.click();
        setTimeout(function () { document.body.removeChild(a); }, 0);
      }

      var RECENT_KEY = 'dsh-timesheet.recent';

      function readRecent() {
        try { var raw = window.localStorage.getItem(RECENT_KEY); return raw ? JSON.parse(raw) : null; }
        catch (e) { return null; }
      }
      function writeRecent(p, tk) {
        try { window.localStorage.setItem(RECENT_KEY, JSON.stringify({ projectId: p, taskId: tk })); }
        catch (e) { /* storage disabled */ }
      }

      var SWATCHES = ['#6128FF', '#3E63DD', '#30A46C', '#F5A524', '#E5484D', '#D6409F', '#9D57EC', '#64748B'];
      var WEEKDAY_LABELS = [['Mon', 1], ['Tue', 2], ['Wed', 3], ['Thu', 4], ['Fri', 5], ['Sat', 6], ['Sun', 0]];

      var ICON_PATHS = {
        clock: ['M20 13a8 8 0 1 1-16 0 8 8 0 0 1 16 0z M12 9v4l2.5 2.5 M9.5 2h5', 's'],
        play: ['M8 5.2v13.6L19 12z', 'f'],
        stop: ['M7.5 7.5h9v9h-9z', 'f'],
        refresh: ['M20.5 12a8.5 8.5 0 1 1-2.5-6 M20.8 4.5v5h-5', 's'],
        grid: ['M4.5 4.5h15v15h-15z M4.5 9.5h15 M9.5 4.5v15 M4.5 14.5h15', 's'],
        sheet: ['M5 4.5h14v15H5z M5 9h14 M5 13.5h14 M10.5 4.5v15', 's'],
        gear: ['M12 9.3a2.7 2.7 0 1 0 0 5.4 2.7 2.7 0 0 0 0-5.4z M12 3v2.4 M12 18.6V21 M3 12h2.4 M18.6 12H21 M5.6 5.6l1.7 1.7 M16.7 16.7l1.7 1.7 M18.4 5.6l-1.7 1.7 M7.3 16.7l-1.7 1.7', 's'],
        close: ['M6.5 6.5l11 11 M17.5 6.5l-11 11', 's'],
        chevL: ['M14.5 6.5 9 12l5.5 5.5', 's'],
        chevR: ['M9.5 6.5 15 12l-5.5 5.5', 's'],
        chevD: ['M6.5 9.5 12 15l5.5-5.5', 's'],
        plus: ['M12 5.5v13 M5.5 12h13', 's'],
        pencil: ['M4.5 19.5l1-4L16 5l3 3-10.5 10.5-4 1z', 's'],
        trash: ['M5 7h14 M9.5 7V4.5h5V7 M6.5 7l1 12.5h9l1-12.5 M10 10.5v6 M14 10.5v6', 's'],
        check: ['M5 12.5l4.5 4.5L19 7.5', 's'],
      };
      function ico(name, size) {
        var spec = ICON_PATHS[name] || ICON_PATHS.clock;
        var s = size || 14;
        var kids = spec[0].split(' M').map(function (d, i) {
          return h('path', { key: i, d: (i === 0 ? d : 'M' + d) });
        });
        return h('svg', { width: s, height: s, viewBox: '0 0 24 24',
          fill: spec[1] === 'f' ? 'currentColor' : 'none',
          stroke: spec[1] === 'f' ? 'none' : 'currentColor',
          strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
          'aria-hidden': 'true', focusable: 'false' }, kids);
      }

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
          var _toastOk = useState(false); var toastOk = _toastOk[0], setToastOk = _toastOk[1];
          var _busy = useState(false); var busy = _busy[0], setBusy = _busy[1];
          var _second = useState(0); var second = _second[0], setSecond = _second[1];
          var toastTimer = useRef(null);
          var _settings = useState(false); var settingsOpen = _settings[0], setSettingsOpen = _settings[1];
          var _drawerTab = useState('settings'); var drawerTab = _drawerTab[0], setDrawerTab = _drawerTab[1];
          // quick-log accumulator
          var _tokens = useState([]); var tokens = _tokens[0], setTokens = _tokens[1];
          var _qCustom = useState(''); var qCustom = _qCustom[0], setQCustom = _qCustom[1];
          var _qDate = useState(todayRefLocal()); var qDate = _qDate[0], setQDate = _qDate[1];
          var _qNote = useState(''); var qNote = _qNote[0], setQNote = _qNote[1];
          var _qErr = useState(''); var qErr = _qErr[0], setQErr = _qErr[1];
          var _newTaskOpen = useState(false); var newTaskOpen = _newTaskOpen[0], setNewTaskOpen = _newTaskOpen[1];
          var _nt = useState({ title: '', description: '' }); var nt = _nt[0], setNt = _nt[1];
          var _confirm = useState(null); var confirmStart = _confirm[0], setConfirmStart = _confirm[1];
          var _confirmNote = useState(''); var confirmNote = _confirmNote[0], setConfirmNote = _confirm[1];
          var _editing = useState(null); var editing = _editing[0], setEditing = _editing[1];
          var _np = useState(null); var npForm = _np[0], setNpForm = _np[1];
          var _editProject = useState(null); var editProject = _editProject[0], setEditProject = _editProject[1];
          var _ntm = useState(null); var ntmForm = _ntm[0], setNtmForm = _ntm[1];
          var _editTask = useState(null); var editTask = _editTask[0], setEditTask = _editTask[1];
          var _settingsForm = useState(null); var settingsForm = _settingsForm[0], setSettingsForm = _settingsForm[1];
          var _csvMenu = useState(false); var csvMenu = _csvMenu[0], setCsvMenu = _csvMenu[1];

          var state = cache.state;
          var sessionsData = cache.sessions;

          function showToast(msg, ok) {
            setToast(msg); setToastOk(!!ok);
            if (toastTimer.current) clearTimeout(toastTimer.current);
            toastTimer.current = setTimeout(function () { setToast(null); }, ok ? 2500 : 4000);
          }

          // ---- data loading (state + sessions for the selected period) ----
          var load = useRef(function () {
            return Promise.all([
              apiCall('/state'),
              apiCall('/sessions?period=' + encodeURIComponent(periodRef.current) + '&ref=' + encodeURIComponent(refRef.current)),
            ]).then(function (res) {
              cache.state = res[0];
              cache.sessions = res[1];
              cache.receivedAt = Date.now();
              cache.skewMs = Date.now() - Date.parse(res[0].serverNow);
              setTick(function (n) { return n + 1; });
            }).catch(function (err) {
              showToast(err.message || 'load failed');
              setTick(function (n) { return n + 1; });
            });
          });
          var periodRef = useRef(period); periodRef.current = period;
          var refRef = useRef(ref); refRef.current = ref;

          useEffect(function () {
            load.current();
            var iv = setInterval(function () {
              if (document.visibilityState === 'visible') load.current();
            }, POLL_MS);
            return function () { clearInterval(iv); };
          }, [period, ref]);

          // live elapsed clock
          useEffect(function () {
            var open = state && state.openSession;
            if (!open) return undefined;
            var iv = setInterval(function () { setSecond(function (s) { return s + 1; }); }, TICK_MS);
            return function () { clearInterval(iv); };
          }, [state && state.openSession && state.openSession.id]);

          // ---- reminder scheduler (Task 9): idle + status ticks in work window ----
          useEffect(function () {
            function sched() {
              var st = cache.state;
              if (!st || !st.settings || !st.settings.remindersEnabled) return;
              if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
              if (document.visibilityState !== 'visible') return;
              var now = new Date();
              var mins = now.getHours() * 60 + now.getMinutes();
              var ws = st.settings.workStart, we = st.settings.workEnd;
              var wsm = parseInt(ws.slice(0, 2), 10) * 60 + parseInt(ws.slice(3, 5), 10);
              var wem = parseInt(we.slice(0, 2), 10) * 60 + parseInt(we.slice(3, 5), 10);
              if (mins < wsm || mins > wem) return;
              if (st.settings.workDays.indexOf(now.getDay()) < 0) return;
              var key = now.getFullYear() + '-' + now.getMonth() + '-' + now.getDate();
              var last = null;
              try { last = JSON.parse(window.localStorage.getItem(NOTIF_KEY) || 'null'); } catch (e) { last = null; }
              if (!last || last.day !== key) last = { day: key, lastMin: wsm - 1, seq: 0 };
              var curMin = mins;
              if (curMin - last.lastMin < (st.settings.reminderIntervalMin || 30)) return;
              var open = st.openSession;
              if (open && !st.settings.statusTickEnabled) return;
              apiCall('/sessions?period=day&ref=' + encodeURIComponent(todayRefLocal())).then(function (r) {
                var title = 'Timesheet';
                var body = '';
                if (open) {
                  var p = st.projects.find(function (x) { return x.id === open.projectId; });
                  var tk = st.tasks.find(function (x) { return x.id === open.taskId; });
                  var el = fmtElapsed(Date.now() - Date.parse(open.start) + cache.skewMs);
                  body = 'In progress: ' + (p ? p.name : '—') + (tk ? ' / ' + tk.title : '') + ' — ' + el +
                    ' · today ' + fmtHM(r.totals.minutes);
                } else {
                  if (r.totals.minutes > 0) return;
                  body = 'Nothing logged today — start a task, or log what you just finished (30m/1h/…).';
                }
                try {
                  new Notification(title, { body: body, tag: 'ts-' + (++last.seq) });
                  last.lastMin = curMin;
                  window.localStorage.setItem(NOTIF_KEY, JSON.stringify(last));
                } catch (e) { /* notification ctor throws on some hosts */ }
              }).catch(function () { /* transient */ });
            }
            sched();
            var iv = setInterval(sched, SCHED_MS);
            return function () { clearInterval(iv); };
          }, []);

          // ---- keep a sensible project/task selection (remembered across loads) ----
          var projects = state ? state.projects : [];
          var tasks = state ? state.tasks : [];
          var globalTasks = state && state.globalTasks ? state.globalTasks : [];
          var GLOBAL_ID = '__global__';
          useEffect(function () {
            if (!state) return;
            if (projects.length === 0) { if (projectId !== null) setProjectId(null); return; }
            var cur = projects.find(function (p) { return p.id === projectId; });
            if (cur) return;
            var r = readRecent();
            if (r && r.projectId && projects.some(function (p) { return p.id === r.projectId; })) {
              setProjectId(r.projectId);
            } else {
              setProjectId(projects[0].id);
            }
          }, [state && projects.length, projectId]);
          useEffect(function () {
            if (!state) return;
            var scoped = tasks.filter(function (x) { return x.projectId === projectId; });
            var all = scoped.concat(globalTasks);
            var cur = all.find(function (x) { return x.id === taskId; });
            if (cur) return;
            var r = readRecent();
            if (r && r.taskId && all.some(function (x) { return x.id === r.taskId; })) {
              setTaskId(r.taskId);
            } else if (scoped.length > 0) {
              setTaskId(scoped[0].id);
            } else if (all.length > 0) {
              setTaskId(all[0].id);
            }
          }, [projectId, taskId, state && tasks.length, state && globalTasks.length]);

          // ---- start / stop ----
          function startTimer() {
            if (!projectId || !taskId) { showToast('Pick a project and a task first'); return; }
            setBusy(true);
            apiCall('/sessions/start', { method: 'POST', body: { projectId: projectId, taskId: taskId } })
              .then(function () { setStopOpen(false); setView('sessions'); })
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

          // ---- quick-log accumulator ----
          var tokenSeq = useRef(0);
          function addToken(mins) {
            if (!Number.isInteger(mins) || mins < 1 || mins > 1440) { setQErr('Duration must be between 1 and 1440 minutes'); return false; }
            setTokens(tokens.concat([{ id: ++tokenSeq.current, min: mins }]));
            setQErr('');
            return true;
          }
          function removeToken(id) {
            setTokens(tokens.filter(function (x) { return x.id !== id; }));
            setQErr('');
          }
          function addCustom() {
            var n = parseInt(qCustom, 10);
            if (!qCustom.trim() || Number.isNaN(n)) { setQErr('Enter a number of minutes'); return; }
            if (addToken(n)) setQCustom('');
          }
          var tokenTotal = tokens.reduce(function (a, x) { return a + x.min; }, 0);
          function saveQuickLog() {
            if (!projectId || !taskId) { setQErr('Pick a project and a task first'); return; }
            if (tokenTotal <= 0) { setQErr('Add at least one duration'); return; }
            if (!/^\d{4}-\d{2}-\d{2}$/.test(qDate)) { setQErr('Date is required'); return; }
            setBusy(true);
            apiCall('/sessions', { method: 'POST', body: {
              projectId: projectId, taskId: taskId, date: qDate,
              durationMin: tokenTotal, note: qNote.trim(),
            } })
              .then(function () {
                showToast('Logged ' + fmtHM(tokenTotal) + ' on ' + qDate, true);
                setTokens([]); setQNote(''); setQCustom(''); setQErr('');
                setView('sessions');
              })
              .catch(function (err) { setQErr(err.message || 'save failed'); })
              .then(function () { setBusy(false); load.current(); });
          }

          // ---- derived data for the views ----
          var openSession = state ? state.openSession : null;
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

          function tasksAgg(isGlobal) {
            var scoped = isGlobal ? globalTasks : tasks.filter(function (x) { return x.projectId === projectId; });
            var byTask = {};
            closed.forEach(function (s) {
              if (!isGlobal && s.projectId !== projectId) return;
              var b = byTask[s.taskId] || (byTask[s.taskId] = { minutes: 0, sessions: [] });
              b.minutes += s.durationMin;
              b.sessions.push(s);
            });
            return scoped.map(function (task) {
              var b = byTask[task.id] || { minutes: 0, sessions: [] };
              return { task: task, minutes: b.minutes, count: b.sessions.length, sessions: b.sessions };
            });
          }

          // ---- render sections ----
          function renderHeader() {
            return h('div', { className: 'ts-head' },
              h('div', { className: 'ts-brand' }, ico('clock', 15), h('span', null, t('title'))),
              h('div', { className: 'ts-actions' },
                h('button', { className: 'ts-iconbtn', type: 'button', title: 'Refresh', 'aria-label': 'Refresh',
                  onClick: function () { setBusy(true); load.current().then(function () { setBusy(false); }); } },
                  ico('refresh', 14)),
                h('div', { className: 'ts-pop' },
                  h('button', { className: 'ts-iconbtn', type: 'button', title: 'Export CSV (pick project)',
                    'aria-label': 'Export CSV', onClick: function () { setCsvMenu(!csvMenu); } },
                    ico('sheet', 14)),
                  csvMenu ? h('div', { className: 'ts-popover', style: { width: 200 } },
                    h('div', { style: { fontSize: '11px', fontWeight: 700, marginBottom: 6 } },
                      'Export ' + (range ? range.label : '') + ' as CSV'),
                    projects.map(function (p) {
                      return h('button', { key: p.id, type: 'button', className: 'ts-pop-item',
                        onClick: function () {
                          setCsvMenu(false);
                          startDownload('/export.csv?projectId=' + encodeURIComponent(p.id) + '&period=' + period + '&ref=' + encodeURIComponent(ref));
                        } },
                        h('span', { className: 'ts-dot-color', style: { background: p.color } }), p.name);
                    })) : null),
                h('button', { className: 'ts-iconbtn', type: 'button', title: 'Export XLSX (all projects + Summary)',
                  'aria-label': 'Export XLSX',
                  onClick: function () { startDownload('/export.xlsx?period=' + period + '&ref=' + encodeURIComponent(ref)); } },
                  ico('grid', 14)),
                h('button', { className: 'ts-iconbtn', type: 'button', title: 'Settings & managers',
                  'aria-label': 'Settings',
                  onClick: function () {
                    setSettingsForm(state ? JSON.parse(JSON.stringify(state.settings)) : null);
                    setSettingsOpen(true);
                  } },
                  ico('gear', 15))));
          }

          function renderToolbar() {
            return h('div', { className: 'ts-toolbar' },
              h('div', { className: 'ts-seg view' }, VIEWS.map(function (v) {
                return h('button', { key: v.id, type: 'button', className: view === v.id ? 'on' : '',
                  onClick: function () { setView(v.id); setExpandedTask(null); } }, v.label);
              })),
              h('div', { className: 'ts-seg period' }, PERIODS.map(function (p) {
                return h('button', { key: p.id, type: 'button', className: period === p.id ? 'on' : '',
                  onClick: function () { setPeriod(p.id); setRef(refForPeriod(p.id, ref)); } }, p.label);
              })),
              h('div', { className: 'ts-nav' },
                h('button', { type: 'button', title: 'Previous', 'aria-label': 'Previous period',
                  onClick: function () { if (range) setRef(range.prevRef); } }, ico('chevL', 13)),
                h('span', { className: 'ts-range-label' }, range ? range.label : '\u2026'),
                h('button', { type: 'button', title: 'Next', 'aria-label': 'Next period',
                  onClick: function () { if (range) setRef(range.nextRef); } }, ico('chevR', 13))));
          }

          function renderSkeleton() {
            return h('div', { className: 'ts-skel' }, h('i'), h('i'), h('i'), h('i'));
          }

          function renderMetrics() {
            var budget = 0;
            if (settings && range) {
              budget = period === 'day' ? (settings.dayMinutes || 0)
                : (range.workdayCount || 0) * (settings.dayMinutes || 0);
            }
            var pct = budget > 0 ? Math.round((totals.minutes * 100) / budget) : 0;
            return h('div', { className: 'ts-metrics' },
              h('div', { className: 'ts-metrics-row' },
                h('span', { className: 'ts-metric-big' }, fmtHM(totals.minutes)),
                h('span', { className: 'ts-metric-sub' },
                  totals.count + ' session' + (totals.count === 1 ? '' : 's') + ' in ' + (range ? range.label : '')),
                budget > 0 ? h('span', { className: 'ts-metric-avail' }, pct + '%') : null),
              budget > 0 ? h('div', { className: 'ts-bar' },
                h('div', { className: 'ts-bar-fill' + (pct > 100 ? ' over' : ''),
                  style: { width: Math.min(pct, 100) + '%' } })) : null,
              budget > 0 ? h('div', { className: 'ts-cap' },
                h('span', null, 'of ' + fmtHM(budget) + ' budget'),
                h('span', null, 'avail ' + pct + '%')) : null);
          }

          function renderLogCard() {
            var rows = [];
            var selRow = h('div', { key: 'sel', className: openSession ? 'ts-log-sel running' : 'ts-log-sel' },
              openSession
                ? h('div', { className: 'ts-running' },
                    h('span', { className: 'ts-dot' }),
                    h('span', { className: 'ts-ctx-label' },
                      (function () {
                        var sp = projects.find(function (p) { return p.id === openSession.projectId; });
                        var st = tasks.find(function (x) { return x.id === openSession.taskId; });
                        return h(Frag, null,
                          sp ? h('span', { className: 'ts-dot-color', style: { background: sp.color, marginRight: 0 } }) : null,
                          h('span', null, (sp ? sp.name : '\u2014') + (st ? ' / ' + st.title : '')));
                      })()),
                    h('span', { className: 'ts-elapsed' }, fmtElapsed((Date.now() + cache.skewMs) - Date.parse(openSession.start))),
                    h('div', { className: 'ts-pop', style: { marginLeft: 'auto' } },
                      h('button', { className: 'ts-btn stop', type: 'button', disabled: busy,
                        onClick: function () { setStopOpen(!stopOpen); } }, ico('stop', 11), 'Stop'),
                      stopOpen ? h('div', { className: 'ts-popover' },
                        h('div', { style: { fontSize: '11px', fontWeight: 700, marginBottom: 6 } }, 'Note (optional)'),
                        h('textarea', { placeholder: 'What did you do on this?', value: note,
                          onChange: function (e) { setNote(e.target.value); } }),
                        h('div', { className: 'ts-pop-actions' },
                          h('button', { className: 'ts-btn ghost', type: 'button',
                            onClick: function () { setStopOpen(false); setNote(''); } }, 'Cancel'),
                          h('button', { className: 'ts-btn stop', type: 'button', disabled: busy,
                            onClick: stopTimer }, 'Stop timer'))) : null))
                : h(Frag, null,
                    h('select', { className: 'ts-select', value: projectId || '', 'aria-label': 'Project',
                      onChange: function (e) { setProjectId(e.target.value); writeRecent(e.target.value, ''); } },
                      h('option', { value: '' }, projects.length ? 'Project\u2026' : 'No projects yet'),
                      projects.map(function (p) { return h('option', { key: p.id, value: p.id }, p.name); })),
                    h('select', { className: 'ts-select', value: taskId || '', 'aria-label': 'Task',
                      onChange: function (e) { setTaskId(e.target.value); writeRecent(projectId, e.target.value); } },
                      h('option', { value: '' }, 'Task\u2026'),
                      h('optgroup', { label: 'Project tasks' },
                        tasks.filter(function (x) { return x.projectId === projectId; }).map(function (x) {
                          return h('option', { key: x.id, value: x.id }, x.title);
                        })),
                      globalTasks.length > 0
                        ? h('optgroup', { label: 'Global tasks' },
                            globalTasks.map(function (x) { return h('option', { key: x.id, value: x.id }, x.title); }))
                        : null),
                    projectId ? h('button', { className: 'ts-iconbtn', type: 'button', title: 'New task in this project',
                      'aria-label': 'New task', onClick: function () { setNewTaskOpen(!newTaskOpen); } }, ico('plus', 14)) : null,
                    h('div', { className: 'ts-pop', style: { marginLeft: 'auto' } },
                      h('button', { className: 'ts-btn start', type: 'button', disabled: busy || !projectId || !taskId,
                        onClick: requestStart, title: 'Start timer (S)' }, ico('play', 12), 'Start'),
                      newTaskOpen ? h('div', { className: 'ts-popover', style: { width: 230 } },
                        h('div', { style: { fontSize: '11px', fontWeight: 700, marginBottom: 6 } }, 'New task'),
                        h('input', { placeholder: 'Title', value: nt.title,
                          onChange: function (e) { setNt({ title: e.target.value, description: nt.description }); } }),
                        h('textarea', { style: { marginTop: 6 }, placeholder: 'Description (optional)', value: nt.description,
                          onChange: function (e) { setNt({ title: nt.title, description: e.target.value }); } }),
                        h('div', { className: 'ts-pop-actions' },
                          h('button', { className: 'ts-btn ghost', type: 'button',
                            onClick: function () { setNewTaskOpen(false); setNt({ title: '', description: '' }); } }, 'Cancel'),
                          h('button', { className: 'ts-btn', type: 'button', disabled: busy,
                            onClick: createTaskFromStrip }, 'Create'))) : null)));
            rows.push(selRow);

            // chip accumulator — target follows the selection above
            var curProject = projects.find(function (p) { return p.id === projectId; });
            var curTask = tasks.find(function (x) { return x.id === taskId; });
            rows.push(h('div', { key: 'add', className: 'ts-log-add' },
              h('div', { className: 'ts-add-label' }, 'Log time to',
                curProject
                  ? h('b', null, h('span', { className: 'ts-dot-color', style: { background: curProject.color, marginRight: 5 } }),
                      curProject.name + (curTask ? ' / ' + curTask.title : ''))
                  : null),
              h('div', { className: 'ts-chips' },
                DUR_CHIPS.map(function (c) {
                  return h('button', { key: c.label, type: 'button', className: 'ts-dchip',
                    onClick: function () { addToken(c.min); }, title: 'Add ' + c.label }, '+' + c.label);
                }),
                h('span', { className: 'ts-custom' },
                  h('input', { type: 'number', min: 1, max: 1440, value: qCustom, 'aria-label': 'Custom minutes',
                    placeholder: 'min',
                    onChange: function (e) { setQCustom(e.target.value); },
                    onKeyDown: function (e) { if (e.key === 'Enter') { e.preventDefault(); addCustom(); } } }),
                  h('button', { className: 'ts-iconbtn', type: 'button', title: 'Add custom minutes', 'aria-label': 'Add custom minutes',
                    onClick: addCustom }, ico('plus', 13)))),
              h('div', { className: 'ts-tokens' },
                tokens.map(function (tk) {
                  return h('span', { key: tk.id, className: 'ts-token' }, fmtHM(tk.min),
                    h('button', { type: 'button', title: 'Remove', 'aria-label': 'Remove ' + fmtHM(tk.min),
                      onClick: function () { removeToken(tk.id); } }, ico('close', 10)));
                }),
                tokens.length > 0
                  ? h('span', { className: 'ts-total' }, h('span', { className: 'lbl' }, 'Total'), fmtHM(tokenTotal))
                  : null)));

            rows.push(h('div', { key: 'foot', className: 'ts-log-foot' },
              h('label', { className: 'ts-field' }, 'Date',
                h('input', { type: 'date', value: qDate, onChange: function (e) { setQDate(e.target.value); } })),
              h('label', { className: 'ts-field', style: { flex: '1 1 130px' } }, 'Note',
                h('input', { type: 'text', placeholder: 'What was done (optional)', value: qNote,
                  onChange: function (e) { setQNote(e.target.value); } })),
              tokens.length > 0
                ? h('button', { className: 'ts-btn ghost', type: 'button',
                    onClick: function () { setTokens([]); setQErr(''); } }, 'Clear')
                : null,
              h('button', { className: 'ts-btn start', type: 'button', disabled: busy || tokenTotal <= 0,
                onClick: saveQuickLog, style: { marginLeft: 'auto' } }, ico('check', 12),
                'Save ' + (tokenTotal > 0 ? fmtHM(tokenTotal) : ''))));

            return h('div', { className: 'ts-log' }, rows,
              qErr ? h('div', { className: 'ts-err', style: { padding: '0 12px 8px' } }, qErr) : null);
          }

          function renderProjectsView() {
            var rows = projectsAgg();
            if (rows.length === 0) {
              return h('div', { className: 'ts-empty' }, 'No projects yet — create one (gear menu) and start logging.');
            }
            return h('div', { className: 'ts-area' },
              h('table', { className: 'ts-table' },
                h('thead', null, h('tr', null,
                  h('th', null, 'Project'), h('th', { className: 'ts-num' }, 'Sessions'),
                  h('th', { className: 'ts-num' }, 'Total'), h('th', { className: 'ts-num' }, 'Avail.'))),
                h('tbody', null, rows.map(function (r) {
                  var denom = (range ? range.workdayCount : 0) * (settings ? settings.dayMinutes : 0);
                  var pct = denom ? Math.round((r.minutes * 100) / denom) : 0;
                  return h('tr', { key: r.project.id, className: 'ts-clickable',
                    onClick: function () { setProjectId(r.project.id); writeRecent(r.project.id, ''); setView('tasks'); setExpandedTask(null); } },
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
            var isGlobal = projectId === GLOBAL_ID;
            var rows = tasksAgg(isGlobal);
            return h('div', null,
              h('div', { className: 'ts-toolbar' },
                h('select', { className: 'ts-select', style: { flex: '1 1 100%', maxWidth: '100%' },
                  value: projectId || '', 'aria-label': 'Project',
                  onChange: function (e) { setProjectId(e.target.value); writeRecent(e.target.value, ''); setExpandedTask(null); } },
                  projects.map(function (p) { return h('option', { key: p.id, value: p.id }, p.name); }),
                  h('option', { value: GLOBAL_ID }, 'Global tasks (shared)'))),
              h('div', { className: 'ts-area' },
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
                            h('span', { className: 'ts-chev', onClick: function () { setExpandedTask(isOpen ? null : r.task.id); } },
                              ico(isOpen ? 'chevD' : 'chevR', 12))),
                          h('td', null, h('div', { style: { fontWeight: 600 } }, r.task.title),
                            r.task.description ? h('div', { className: 'ts-muted' }, r.task.description) : null),
                          h('td', { className: 'ts-num' }, r.count),
                          h('td', { className: 'ts-num' }, fmtHM(r.minutes))));
                        if (isOpen) {
                          kids.push(h('tr', { key: r.task.id + '/sub' },
                            h('td', { colSpan: 4, style: { padding: 0 } },
                              r.sessions.length === 0
                                ? h('div', { className: 'ts-empty', style: { padding: '12px' } }, 'No sessions in this period')
                                : h('table', { className: 'ts-table' },
                                    h('tbody', null, r.sessions.map(function (s, i) {
                                      return h('tr', { key: s.id || i },
                                        h('td', null, s.date),
                                        h('td', { className: 'ts-num' }, fmtHM(s.durationMin)),
                                        h('td', { className: 'ts-muted' }, s.note || ''));
                                    })) ))));
                        }
                        return kids;
                      })))));
          }

          function startEdit(s) {
            setEditing({ id: s.id, projectId: s.projectId, taskId: s.taskId, date: s.date,
              durationMin: s.durationMin, note: s.note || '', error: '' });
          }
          function submitEdit() {
            if (!editing) return;
            var dm = parseInt(editing.durationMin, 10);
            if (Number.isNaN(dm) || dm < 1 || dm > 1440) { setEditing(Object.assign({}, editing, { error: 'Duration must be 1–1440 minutes' })); return; }
            if (!/^\d{4}-\d{2}-\d{2}$/.test(editing.date)) { setEditing(Object.assign({}, editing, { error: 'Date is required' })); return; }
            setBusy(true);
            apiCall('/sessions/' + encodeURIComponent(editing.id), {
              method: 'PATCH',
              body: { projectId: editing.projectId, taskId: editing.taskId, date: editing.date, durationMin: dm, note: editing.note },
            })
              .then(function () { showToast('Session updated', true); setEditing(null); })
              .catch(function (err) { setEditing(Object.assign({}, editing, { error: err.message || 'update failed' })); })
              .then(function () { setBusy(false); load.current(); });
          }
          function deleteSessionRow(s) {
            var label = 'Delete this session (' + s.date + ', ' + fmtHM(s.durationMin) + ')?';
            if (!window.confirm(label)) return;
            setBusy(true);
            apiCall('/sessions/' + encodeURIComponent(s.id), { method: 'DELETE' })
              .then(function () { showToast('Session deleted', true); })
              .catch(function (err) { showToast(err.message || 'delete failed'); })
              .then(function () { setBusy(false); load.current(); });
          }

          function renderSessionsView() {
            var taskMap = {};
            tasks.forEach(function (x) { taskMap[x.id] = x; });
            globalTasks.forEach(function (x) { taskMap[x.id] = x; });
            var projMap = {};
            projects.forEach(function (p) { projMap[p.id] = p; });
            var rows = closed.map(function (s, i) {
              var t2 = taskMap[s.taskId];
              var p2 = projMap[s.projectId];
              var out = [h('tr', { key: s.id || i },
                h('td', { style: { whiteSpace: 'nowrap' } }, s.date),
                h('td', { style: { whiteSpace: 'nowrap' } },
                  h('span', { className: 'ts-dot-color', style: { background: p2 ? p2.color : '#888' } }),
                  p2 ? p2.name : '\u2014'),
                h('td', null,
                  h('div', { style: { fontWeight: 600 } }, t2 ? t2.title : '(deleted task)'),
                  s.note ? h('div', { className: 'ts-muted', style: { fontStyle: 'italic' } }, '\u00B6 ' + s.note) : null),
                h('td', { className: 'ts-num' }, fmtHM(s.durationMin)),
                h('td', { style: { whiteSpace: 'nowrap', textAlign: 'right' } },
                  h('button', { className: 'ts-iconbtn', type: 'button', title: 'Edit', 'aria-label': 'Edit session',
                    onClick: function () { startEdit(s); } }, ico('pencil', 13)),
                  h('button', { className: 'ts-iconbtn', type: 'button', title: 'Delete', 'aria-label': 'Delete session',
                    onClick: function () { deleteSessionRow(s); } }, ico('trash', 13))))];
              if (editing && editing.id === s.id) {
                out = [out, h('tr', { key: s.id + '/edit' },
                  h('td', { colSpan: 5, style: { padding: 0 } },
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
                          h('optgroup', { label: 'Project tasks' },
                            tasks.filter(function (x) { return x.projectId === editing.projectId; }).map(function (x) { return h('option', { key: x.id, value: x.id }, x.title); })),
                          globalTasks.length > 0
                            ? h('optgroup', { label: 'Global tasks' },
                                globalTasks.map(function (x) { return h('option', { key: x.id, value: x.id }, x.title); }))
                            : null)),
                      h('label', { className: 'ts-field' }, 'Date',
                        h('input', { type: 'date', value: editing.date, onChange: function (e) { setEditing(Object.assign({}, editing, { date: e.target.value })); } })),
                      h('label', { className: 'ts-field' }, 'Minutes',
                        h('input', { type: 'number', min: 1, max: 1440, value: editing.durationMin,
                          onChange: function (e) { setEditing(Object.assign({}, editing, { durationMin: e.target.value })); } })),
                      h('label', { className: 'ts-field', style: { flex: '1 1 100%' } }, 'Note',
                        h('input', { type: 'text', value: editing.note, onChange: function (e) { setEditing(Object.assign({}, editing, { note: e.target.value })); } })),
                      editing.error ? h('div', { className: 'ts-err' }, editing.error) : null,
                      h('button', { className: 'ts-btn ghost', type: 'button', onClick: function () { setEditing(null); } }, 'Cancel'),
                      h('button', { className: 'ts-btn', type: 'button', disabled: busy, onClick: submitEdit }, 'Save'))))];
              }
              return out;
            });
            return h('div', { className: 'ts-area' },
              closed.length === 0
                ? h('div', { className: 'ts-empty' }, 'No sessions in this period.')
                : h('table', { className: 'ts-table' },
                    h('thead', null, h('tr', null,
                      h('th', null, 'Date'), h('th', null, 'Project'), h('th', null, 'Task'),
                      h('th', { className: 'ts-num' }, 'Total'),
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
            new Notification('dsh-timesheet', { body: 'Test notification — scheduler active.' });
            showToast('Test notification sent', true);
          }
          function renderSettingsTab() {
            if (!settingsForm) return h('div', { className: 'ts-skel' }, h('i'), h('i'));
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
            if (!window.confirm('Delete project \u201C' + p.name + '\u201D with ' + tasksN + ' task(s) and all their sessions?')) return;
            setBusy(true);
            apiCall('/projects/' + encodeURIComponent(p.id), { method: 'DELETE' })
              .then(function (res) { showToast('Deleted project (' + (res.sessions || 0) + ' sessions, ' + (res.minutes || 0) + ' min)', true); })
              .catch(function (err) { showToast((err.message || 'delete failed') + (err.guidance ? ' — ' + err.guidance : '')); })
              .then(function () { setBusy(false); load.current(); });
          }
          function renderProjectsTab() {
            return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 10 } },
              h('table', { className: 'ts-table' },
                h('thead', null, h('tr', null,
                  h('th', null, 'Project'), h('th', null, 'Claim'), h('th', { className: 'ts-num' }, 'Avail%'), h('th', { style: { width: 60 } }, ''))),
                h('tbody', null, projects.map(function (p) {
                  return h('tr', { key: p.id },
                    h('td', null, h('span', { className: 'ts-dot-color', style: { background: p.color } }), p.name),
                    h('td', null, p.claim || '\u2014'),
                    h('td', { className: 'ts-num' }, p.availabilityPct),
                    h('td', { style: { textAlign: 'right', whiteSpace: 'nowrap' } },
                      h('button', { className: 'ts-iconbtn', type: 'button', title: 'Edit', 'aria-label': 'Edit project',
                        onClick: function () { setEditProject({ id: p.id, name: p.name, color: p.color, claim: p.claim, availabilityPct: String(p.availabilityPct) }); setNpForm(null); } }, ico('pencil', 13)),
                      h('button', { className: 'ts-iconbtn', type: 'button', title: 'Delete', 'aria-label': 'Delete project',
                        onClick: function () { deleteProjectConfirm(p); } }, ico('trash', 13))));
                }))),
              editProject ? h('div', { className: 'ts-form', style: { border: '1px solid var(--ts-line)', borderRadius: 10 } },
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
              npForm ? h('div', { className: 'ts-form', style: { border: '1px solid var(--ts-line)', borderRadius: 10 } },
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
                onClick: function () { setNpForm({ name: '', color: SWATCHES[0], claim: '', availabilityPct: '100' }); setEditProject(null); } }, ico('plus', 12), 'New project') : null);
          }
          function createTaskM() {
            if (!ntmForm) return;
            var title = (ntmForm.title || '').trim();
            if (!ntmForm.projectId) { showToast('Pick a project (or Global)'); return; }
            if (!title) { showToast('Task title is required'); return; }
            setBusy(true);
            var req = ntmForm.projectId === GLOBAL_ID
              ? apiCall('/global-tasks', { method: 'POST', body: { title: title, description: (ntmForm.description || '').trim() } })
              : apiCall('/tasks', { method: 'POST', body: { projectId: ntmForm.projectId, title: title, description: (ntmForm.description || '').trim() } });
            req
              .then(function () { showToast('Task created', true); setNtmForm(Object.assign({}, ntmForm, { title: '', description: '' })); })
              .catch(function (err) { showToast(err.message || 'create failed'); })
              .then(function () { setBusy(false); load.current(); });
          }
          function saveTaskEdit() {
            if (!editTask) return;
            var title = (editTask.title || '').trim();
            if (!title) { showToast('Task title is required'); return; }
            setBusy(true);
            apiCall((editTask.global ? '/global-tasks/' : '/tasks/') + encodeURIComponent(editTask.id), { method: 'PATCH',
              body: { title: title, description: (editTask.description || '').trim() } })
              .then(function () { showToast('Task updated', true); setEditTask(null); })
              .catch(function (err) { showToast(err.message || 'update failed'); })
              .then(function () { setBusy(false); load.current(); });
          }
          function deleteTaskConfirm(t2) {
            var sessionsN = t2.sessionCount;
            if (!window.confirm('Delete task \u201C' + t2.title + '\u201D' + (sessionsN ? ' with ' + sessionsN + ' session(s)?' : '?'))) return;
            setBusy(true);
            apiCall((t2.global ? '/global-tasks/' : '/tasks/') + encodeURIComponent(t2.id), { method: 'DELETE' })
              .then(function () { showToast('Task deleted', true); })
              .catch(function (err) { showToast(err.message || 'delete failed'); })
              .then(function () { setBusy(false); load.current(); });
          }
          function renderTasksTab() {
            var byProj = {};
            tasks.forEach(function (x) { (byProj[x.projectId] = byProj[x.projectId] || []).push(x); });
            return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 10 } },
              globalTasks.length > 0 ? h('div', null,
                h('div', { style: { fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', padding: '4px 0' } }, 'Global tasks'),
                h('table', { className: 'ts-table' },
                  h('tbody', null, globalTasks.map(function (x) {
                    return h('tr', { key: x.id },
                      h('td', null, h('div', { style: { fontWeight: 600 } }, x.title),
                        x.description ? h('div', { className: 'ts-muted' }, x.description) : null),
                      h('td', { style: { textAlign: 'right', whiteSpace: 'nowrap' } },
                        h('button', { className: 'ts-iconbtn', type: 'button', title: 'Edit', 'aria-label': 'Edit task',
                          onClick: function () { setEditTask({ id: x.id, title: x.title, description: x.description || '', global: true }); setNtmForm(null); } }, ico('pencil', 13)),
                        h('button', { className: 'ts-iconbtn', type: 'button', title: 'Delete', 'aria-label': 'Delete task',
                          onClick: function () { deleteTaskConfirm(x); } }, ico('trash', 13))));
                  })))) : null,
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
                          h('button', { className: 'ts-iconbtn', type: 'button', title: 'Edit', 'aria-label': 'Edit task',
                            onClick: function () { setEditTask({ id: x.id, title: x.title, description: x.description || '' }); setNtmForm(null); } }, ico('pencil', 13)),
                          h('button', { className: 'ts-iconbtn', type: 'button', title: 'Delete', 'aria-label': 'Delete task',
                            onClick: function () { deleteTaskConfirm(x); } }, ico('trash', 13))));
                    }))));
              }),
              editTask ? h('div', { className: 'ts-form', style: { border: '1px solid var(--ts-line)', borderRadius: 10 } },
                h('div', { style: { width: '100%', fontWeight: 700, fontSize: '11px', textTransform: 'uppercase' } }, 'Edit task'),
                h('label', { className: 'ts-field', style: { flex: '1 1 100%' } }, 'Title',
                  h('input', { value: editTask.title, onChange: function (e) { setEditTask(Object.assign({}, editTask, { title: e.target.value })); } })),
                h('label', { className: 'ts-field', style: { flex: '1 1 100%' } }, 'Description',
                  h('input', { value: editTask.description, onChange: function (e) { setEditTask(Object.assign({}, editTask, { description: e.target.value })); } })),
                h('button', { className: 'ts-btn ghost', type: 'button', onClick: function () { setEditTask(null); } }, 'Cancel'),
                h('button', { className: 'ts-btn', type: 'button', disabled: busy, onClick: saveTaskEdit }, 'Save'))
              : null,
              ntmForm && !editTask ? h('div', { className: 'ts-form', style: { border: '1px solid var(--ts-line)', borderRadius: 10 } },
                h('div', { style: { width: '100%', fontWeight: 700, fontSize: '11px', textTransform: 'uppercase' } }, 'New task'),
                h('label', { className: 'ts-field', style: { flex: '1 1 100%' } }, 'Project',
                  h('select', { value: ntmForm.projectId, onChange: function (e) { setNtmForm(Object.assign({}, ntmForm, { projectId: e.target.value })); } },
                    h('option', { value: '' }, 'Project\u2026'),
                    projects.map(function (p) { return h('option', { key: p.id, value: p.id }, p.name); }),
                    h('option', { value: GLOBAL_ID }, 'Global tasks (shared)'))),
                h('label', { className: 'ts-field', style: { flex: '1 1 100%' } }, 'Title',
                  h('input', { value: ntmForm.title, onChange: function (e) { setNtmForm(Object.assign({}, ntmForm, { title: e.target.value })); } })),
                h('label', { className: 'ts-field', style: { flex: '1 1 100%' } }, 'Description',
                  h('input', { value: ntmForm.description, onChange: function (e) { setNtmForm(Object.assign({}, ntmForm, { description: e.target.value })); } })),
                h('button', { className: 'ts-btn ghost', type: 'button', onClick: function () { setNtmForm(null); } }, 'Cancel'),
                h('button', { className: 'ts-btn', type: 'button', disabled: busy, onClick: createTaskM }, 'Create'))
              : null,
              !ntmForm && !editTask && projects.length > 0 ? h('button', { className: 'ts-btn ghost', type: 'button',
                onClick: function () { setNtmForm({ projectId: projects[0].id, title: '', description: '' }); setEditTask(null); } }, ico('plus', 12), 'New task') : null);
          }
          function renderDrawer() {
            var tabs = [{ id: 'settings', label: 'Settings' }, { id: 'projects', label: 'Projects' }, { id: 'tasks', label: 'Tasks' }];
            return h('div', { className: 'ts-scrim', onClick: function () { setSettingsOpen(false); } },
              h('div', { className: 'ts-drawer', onClick: function (e) { e.stopPropagation(); } },
                h('div', { className: 'ts-drawer-head' },
                  h('h3', { style: { margin: 0, fontSize: '13px' } }, 'Settings'),
                  h('button', { className: 'ts-iconbtn', type: 'button', title: 'Close', 'aria-label': 'Close',
                    onClick: function () { setSettingsOpen(false); } }, ico('close', 13))),
                h('div', { className: 'ts-seg' }, tabs.map(function (tb) {
                  return h('button', { key: tb.id, type: 'button', className: drawerTab === tb.id ? 'on' : '',
                    onClick: function () { setDrawerTab(tb.id); } }, tb.label);
                })),
                drawerTab === 'settings' ? renderSettingsTab()
                  : drawerTab === 'projects' ? renderProjectsTab()
                  : renderTasksTab()));
          }
          function renderConfirmModal() {
            if (!confirmStart || !openSession) return null;
            var sp = projects.find(function (p) { return p.id === openSession.projectId; });
            var st = tasks.find(function (x) { return x.id === openSession.taskId; });
            var elapsed = fmtElapsed((Date.now() + cache.skewMs) - Date.parse(openSession.start));
            return h('div', { className: 'ts-scrim center', onClick: function () { setConfirmStart(null); } },
              h('div', { className: 'ts-modal-card', onClick: function (e) { e.stopPropagation(); } },
                h('div', { style: { fontWeight: 700 } }, 'Stop the running timer first?'),
                h('div', { style: { fontSize: '12px', opacity: .85 } },
                  'Running: ' + (sp ? sp.name : '\u2014') + ' \u00B7 ' + (st ? st.title : '\u2014') + ' \u2014 ' + elapsed),
                h('textarea', { style: { minHeight: 52 }, placeholder: 'Note for the running session (optional)',
                  value: confirmNote, onChange: function (e) { setConfirmNote(e.target.value); } }),
                h('div', { className: 'ts-pop-actions' },
                  h('button', { className: 'ts-btn ghost', type: 'button', onClick: function () { setConfirmStart(null); } }, 'Cancel'),
                  h('button', { className: 'ts-btn', type: 'button', disabled: busy, onClick: confirmStopAndStart }, 'Stop & start new'))));
          }

          // qDate follows Day-view navigation
          useEffect(function () {
            if (period === 'day' && /^\d{4}-\d{2}-\d{2}$/.test(ref)) setQDate(ref);
          }, [period, ref]);

          return h('div', { className: 'ts-panel' },
            h('style', null, CSS),
            h('div', { className: 'ts-top' },
              renderHeader(),
              renderToolbar()),
            sessionsData ? renderMetrics() : h('div', { className: 'ts-skel' }, h('i')),
            state ? renderLogCard() : h('div', { className: 'ts-skel' }, h('i'), h('i')),
            (state && sessionsData)
              ? (view === 'projects' ? renderProjectsView()
                : view === 'tasks' ? renderTasksView()
                : renderSessionsView())
              : renderSkeleton(),
            settingsOpen ? renderDrawer() : null,
            renderConfirmModal(),
            h('div', { className: 'ts-vfooter' }, h('span', null, 'dsh-timesheet v' + VERSION)),
            toast ? h('div', { className: 'ts-toast' + (toastOk ? ' ok' : '') }, toast) : null);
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
