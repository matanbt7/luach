/* Shared helpers for board.html / selftest.html / phone.html.
 * Plain ES2018, no build step. Deliberately avoids optional chaining / nullish
 * coalescing so it also parses on older Chromium-based WebViews. */
(function (g) {
  'use strict';

  /** fetch JSON with a timeout. opts: {method, body, timeoutMs, allow404} */
  function api(path, opts) {
    opts = opts || {};
    var init = { method: opts.method || 'GET', cache: 'no-store', headers: {} };
    if (opts.body !== undefined) {
      init.body = JSON.stringify(opts.body);
      init.headers['Content-Type'] = 'application/json';
    }
    var timer = null;
    if (typeof AbortController !== 'undefined') {
      var ctrl = new AbortController();
      init.signal = ctrl.signal;
      timer = setTimeout(function () { ctrl.abort(); }, opts.timeoutMs || 8000);
    }
    return fetch(path, init).then(function (r) {
      if (timer) clearTimeout(timer);
      if (r.status === 404 && opts.allow404) return null;
      if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + path);
      return r.json();
    }, function (e) {
      if (timer) clearTimeout(timer);
      throw e;
    });
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  /** 93784000 -> "1 ימים 02:03:04" */
  function fmtDuration(ms) {
    if (ms == null || isNaN(ms)) return '—';
    var s = Math.max(0, Math.floor(ms / 1000));
    var d = Math.floor(s / 86400); s -= d * 86400;
    var h = Math.floor(s / 3600); s -= h * 3600;
    var m = Math.floor(s / 60); s -= m * 60;
    var hms = pad2(h) + ':' + pad2(m) + ':' + pad2(s);
    return d > 0 ? d + ' ימים ' + hms : hms;
  }

  function fmtDateTime(ms) {
    if (!ms) return '—';
    try {
      return new Date(ms).toLocaleString('he-IL', {
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
      });
    } catch (e) {
      return new Date(ms).toISOString();
    }
  }

  function chromeVersion(ua) {
    var m = /Chrome\/([\d.]+)/.exec(ua || navigator.userAgent);
    return m ? m[1] : null;
  }

  var REASONS = {
    'process-start': 'תהליך האפליקציה עלה',
    'boot': 'אתחול מכשיר (BOOT_COMPLETED)',
    'package-replaced': 'האפליקציה עודכנה',
    'launcher': 'נפתח מהמשגר',
    'home': 'נפתח כמסך הבית',
    'activity-from-boot': 'הלוח הוצג אחרי אתחול',
    'activity-from-package-replaced': 'הלוח הוצג אחרי עדכון',
    'activity-other': 'הלוח נפתח (אחר)',
    'render-process-gone': 'מנוע WebView קרס – נוצר מחדש',
    'watchdog-reload': 'אין דופק מהלוח – רענון',
    'board-load-error': 'שגיאת טעינת לוח',
    'webview-provider': 'ספק WebView (חדש/שונה)',
    'webview-create-failed': 'יצירת WebView נכשלה',
    'selftest-result': 'תוצאת בדיקה עצמית',
    'time-changed': 'השעון שונה (סנכרון/ידני)',
    'timezone-changed': 'אזור הזמן שונה',
    'home-alias': 'שינוי מצב "אפליקציית בית"',
    'server-failed': 'שרת מקומי לא עלה'
  };

  function reasonLabel(r) { return REASONS[r] || r; }

  function compactDetail(d) {
    if (!d) return '';
    var parts = [];
    Object.keys(d).forEach(function (k) {
      var v = d[k];
      if (v === null || v === undefined || v === '') return;
      if (typeof v === 'object') v = JSON.stringify(v);
      parts.push(k + '=' + v);
    });
    return parts.join('  ');
  }

  /** Render events (oldest-first array from the API) newest-first into a <ol>/<ul>. */
  function renderEvents(el, events, limit) {
    if (!el) return;
    var list = (events || []).slice().reverse().slice(0, limit || 20);
    if (!list.length) { el.innerHTML = '<li class="muted">אין אירועים עדיין</li>'; return; }
    el.innerHTML = list.map(function (e) {
      var warn = /gone|watchdog|error|failed/.test(e.reason) ? ' warn' : '';
      return '<li class="ev' + warn + '">' +
        '<span class="ev-time" dir="ltr">' + esc(fmtDateTime(e.wall)) + '</span> ' +
        '<span class="ev-reason">' + esc(reasonLabel(e.reason)) + '</span> ' +
        '<code class="ev-code" dir="ltr">' + esc(e.reason) + '</code>' +
        (e.detail ? '<div class="ev-detail" dir="ltr">' + esc(compactDetail(e.detail)) + '</div>' : '') +
        '</li>';
    }).join('');
  }

  /**
   * TV pages only (board, selftest): tell the native watchdog the page is alive.
   * The server accepts heartbeats from 127.0.0.1 only, so phones can't fake it.
   */
  function startHeartbeat(page, onResult) {
    function beat() {
      api('/api/heartbeat', { method: 'POST', body: { page: page, jsUptimeMs: Math.round(performance.now()) } })
        .then(function (r) { if (onResult) onResult(true, r); })
        .catch(function (e) { if (onResult) onResult(false, e); });
    }
    beat();
    return setInterval(beat, 30000);
  }

  function onTvBack(fn) { window.addEventListener('tv-back', fn); }

  g.Spike = {
    api: api,
    esc: esc,
    pad2: pad2,
    fmtDuration: fmtDuration,
    fmtDateTime: fmtDateTime,
    chromeVersion: chromeVersion,
    reasonLabel: reasonLabel,
    renderEvents: renderEvents,
    startHeartbeat: startHeartbeat,
    onTvBack: onTvBack
  };
})(window);
