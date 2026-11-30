/* Example bundle that satisfies the self-test harness contract (see selftest.html).
 * It is NOT the real engine: it only proves the harness, the POST and the board display
 * work on a device. Open selftest.html?bundle=selftest-bundle.example.js to run it.
 * The real `selftest-bundle.js` will be produced by the web build of the engine. */
(function () {
  'use strict';

  function check(name, fn) {
    try {
      var r = fn();
      return { name: name, ok: r === true, detail: r === true ? '' : String(r) };
    } catch (e) {
      return { name: name, ok: false, detail: String(e && e.message) };
    }
  }

  window.SELFTEST_META = { engineVersion: 'example-0', builtAt: '2026-11-30' };

  window.runSelftest = function () {
    var results = [
      check('intl.hebrew-calendar', function () {
        var f = new Intl.DateTimeFormat('he-IL-u-ca-hebrew', { year: 'numeric' });
        return f.resolvedOptions().calendar === 'hebrew' || 'calendar=' + f.resolvedOptions().calendar;
      }),
      check('intl.timezone-jerusalem', function () {
        var s = new Date(Date.UTC(2026, 0, 1, 12, 0, 0)).toLocaleString('en-US', {
          timeZone: 'Asia/Jerusalem', hour: '2-digit', hour12: false
        });
        return /14/.test(s) || 'got ' + s;
      }),
      check('date.dst-israel-summer', function () {
        var s = new Date(Date.UTC(2026, 6, 1, 12, 0, 0)).toLocaleString('en-US', {
          timeZone: 'Asia/Jerusalem', hour: '2-digit', hour12: false
        });
        return /15/.test(s) || 'got ' + s;
      }),
      check('math.trig-precision', function () {
        return Math.abs(Math.sin(Math.PI / 6) - 0.5) < 1e-12 || 'sin(pi/6)=' + Math.sin(Math.PI / 6);
      }),
      check('es2018.object-spread', function () {
        var o = Object.assign({}, { a: 1 }, { b: 2 });
        return o.a === 1 && o.b === 2;
      })
    ];
    var passed = results.filter(function (r) { return r.ok; }).length;
    return Promise.resolve({
      passed: passed,
      failed: results.length - passed,
      results: results,
      userAgent: navigator.userAgent,
      intl: { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }
    });
  };
})();
