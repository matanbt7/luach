// Engine self-test that runs INSIDE the target WebView (Android TV / Electron / browser).
// Bundled by build-selftest.mjs into selftest-bundle.js; exposes window.runSelftest().
// Same golden values as lab/test-engine.mjs, because Intl/ICU/tzdata in a TV WebView can differ from Node.
import {HDate, months} from '@hebcal/core';
// The real product engine (TS), incl. its Chromium<98 polyfills (structuredClone) loaded first.
import * as E from '../../packages/engine/src/index.ts';

const JLM = {latitude: 31.778, longitude: 35.2354, tzid: 'Asia/Jerusalem', il: true, nusach: 'ashkenaz', candleLightingMins: 40, walledCity: true};
const TLV = {latitude: 32.0809, longitude: 34.7806, tzid: 'Asia/Jerusalem', il: true, nusach: 'sefard'};
const NYC = {latitude: 40.7128, longitude: -74.006, tzid: 'America/New_York', il: false, nusach: 'ashkenaz'};
const KFS = {latitude: 32.175, longitude: 34.90694, elevation: 57, tzid: 'Asia/Jerusalem', il: true, cityName: 'Kfar Saba'};
const BSH = {latitude: 32.49658, longitude: 35.4965, elevation: -120, tzid: 'Asia/Jerusalem', il: true, cityName: 'Beit Shean'};

// wall-clock "YYYY-MM-DDTHH:MM" in tzid -> instant. Uses the engine's zonedTime, NOT
// timeZoneName:'longOffset' (that needs Chrome 95; our floor is Chromium 90).
function at(iso, tzid) {
  const [d, t] = iso.split('T');
  const [y, m, dd] = d.split('-').map(Number);
  const [h, mi] = t.split(':').map(Number);
  return E.zonedTime({y, m, d: dd}, h, mi, tzid);
}
const board = (iso, cfg) => E.boardData(at(iso, cfg.tzid), cfg);
const hm = d => new Intl.DateTimeFormat('en-GB', {timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).format(d);
const minDiff = (d, s) => { const [h, m] = hm(d).split(':').map(Number); const [h2, m2] = s.split(':').map(Number); return Math.abs(h * 60 + m - h2 * 60 - m2); };
function eq(a, b, msg) { if (a !== b) throw new Error(`${msg}: got ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`); }
function ok(v, msg) { if (!v) throw new Error(msg); }

const CASES = [
  ['Intl: Asia/Jerusalem offsets (winter +2, summer +3, DST starts Friday 26.3.2027)', () => {
    const off = iso => E.tzOffsetMinutes(new Date(iso), 'Asia/Jerusalem');
    eq(off('2027-01-15T12:00Z'), 120, 'winter offset');
    eq(off('2027-07-15T12:00Z'), 180, 'summer offset');
    eq(off('2027-03-25T12:00Z'), 120, 'before DST');
    eq(off('2027-03-26T12:00Z'), 180, 'DST from Friday 26.3.2027');
  }],
  ['Hebrew date flips after sunset', () => {
    eq(board('2026-11-29T12:00', JLM).hebrewDate, 'י״ט כסלו תשפ״ז', 'noon');
    eq(board('2026-11-29T21:00', JLM).hebrewDate, 'כ׳ כסלו תשפ״ז', 'night');
  }],
  ['Chanukah: Al HaNissim from night of 25 Kislev', () => {
    eq(board('2026-12-04T12:00', NYC).tefillah.alHanisim, false, 'day 24 Kislev');
    eq(board('2026-12-04T19:00', NYC).tefillah.alHanisim, true, 'night');
    eq(board('2026-12-04T12:00', NYC).chanukahCandlesTonight, 1, 'candles');
  }],
  ['Tal uMatar diaspora Dec 4/5', () => {
    eq(board('2026-12-04T20:00', NYC).tefillah.talUmatar, true, '2026');
    eq(board('2027-12-04T20:00', NYC).tefillah.talUmatar, false, '2027 (2028 leap)');
  }],
  ['Tal uMatar Israel 7 Cheshvan', () => {
    eq(E.tefillah(new HDate(6, months.CHESHVAN, 5787), TLV).talUmatar, false, '6');
    eq(E.tefillah(new HDate(7, months.CHESHVAN, 5787), TLV).talUmatar, true, '7');
  }],
  ['Purim / Shushan Purim (walled city)', () => {
    eq(E.tefillah(new HDate(15, months.ADAR_II, 5787), JLM).alHanisim, true, 'JLM 15');
    eq(E.tefillah(new HDate(15, months.ADAR_II, 5787), TLV).alHanisim, false, 'TLV 15');
  }],
  ['Shabbat Mevarchim Tevet 5787 + molad', () => {
    const m = board('2026-11-29T12:00', JLM).shabbat.mevarchim;
    eq(m.announcement, 'ראש חודש טבת יהיה ביום חמישי וביום שישי', 'announcement');
    eq(m.molad.short, 'יום רביעי 11:11 ו-4 חלקים', 'molad');
  }],
  ['Omer text and night count', () => {
    eq(E.omerFor(new HDate(16, months.NISAN, 5787), 'בעומר').text, 'היום יום אחד בעומר', 'baomer');
    eq(board('2027-04-23T19:30', JLM).omer.day, 2, 'night = next day');
  }],
  ['Haftarah Shekalim: Sefard differs', () => {
    const s = board('2027-03-04T12:00', TLV).shabbat;
    ok(/יא:יז/.test(s.haftaraSefard) && /יב:א/.test(s.haftaraAshkenaz), `${s.haftaraAshkenaz} | ${s.haftaraSefard}`);
  }],
  ['No public Aneinu on Yom Kippur Katan / BeHaB', () => {
    eq(E.tefillah(new HDate(29, months.CHESHVAN, 5787), TLV).aneinu, false, 'YKK');
    eq(E.tefillah(new HDate(17, months.TAMUZ, 5787), TLV).aneinu, true, '17 Tammuz');
  }],
  ['Negative elevation (Beit She\'an) does not crash', () => { board('2026-11-30T12:00', {...BSH, useElevation: true}); }],
  ['Or HaChaim vs karvenu.co.il, Kfar Saba + Beit She\'an 30.11.2026', () => {
    const ref = [[KFS, {alot: '05:20', sunrise: '06:21', shmaMGA: '08:24', shmaGRA: '08:55', plag: '15:44', sunset: '16:37', tzeit: '16:48', tzeitRT: '17:38'}],
      [BSH, {alot: '05:20', sunrise: '06:21', shmaMGA: '08:23', shmaGRA: '08:54', plag: '15:40', sunset: '16:32', tzeit: '16:44', tzeitRT: '17:34'}]];
    for (const [cfg, exp] of ref) {
      const zs = E.zmanimFor({y: 2026, m: 11, d: 30}, {...cfg, useElevation: true, zmanimProfile: 'orHachaim'});
      for (const [k, v] of Object.entries(exp)) { const z = zs.find(x => x.key === k); ok(minDiff(z.time, v) <= 1, `${cfg.cityName} ${k}: ${hm(z.time)} vs ${v}`); }
    }
  }],
  ['Shabbat times vs mako (18 min), Kfar Saba + Beit She\'an', () => {
    for (const [cfg, c, x, rt] of [[KFS, '16:17', '17:15', '17:47'], [BSH, '16:14', '17:12', '17:44']]) {
      const s = E.shabbatTimes(new HDate(new Date(2026, 11, 5)), {...cfg, candleLightingMins: 18});
      ok(minDiff(s.candleLighting, c) <= 1 && minDiff(s.havdalah, x) <= 1 && minDiff(s.havdalahRabbeinuTam, rt) <= 1,
        `${cfg.cityName}: ${hm(s.candleLighting)}/${hm(s.havdalah)}/${hm(s.havdalahRabbeinuTam)}`);
    }
  }],
  ['Invariant: one Hebrew year (5787) of tefillah flags, Israel + diaspora', () => {
    for (const cfg of [TLV, NYC]) {
      let al = 0, runs = 0, prev = null, hd = new HDate(1, months.TISHREI, 5787);
      for (let i = 0; i < HDate.daysInYear(5787); i++, hd = hd.next()) {
        const t = E.tefillah(hd, cfg);
        if (t.alHanisim) al++;
        if (prev !== null && t.talUmatar !== prev) runs++;
        prev = t.talUmatar;
      }
      eq(al, 9, `al hanisim days ${cfg.tzid}`);
      eq(runs, 2, `tal umatar block ${cfg.tzid}`);
    }
  }],
];

export async function runSelftest() {
  const results = [];
  const t0 = performance.now();
  for (const [name, fn] of CASES) {
    const s = performance.now();
    try { fn(); results.push({name, ok: true, ms: Math.round(performance.now() - s)}); }
    catch (e) { results.push({name, ok: false, detail: String(e && e.message || e), ms: Math.round(performance.now() - s)}); }
  }
  const ro = Intl.DateTimeFormat().resolvedOptions();
  return {
    passed: results.filter(r => r.ok).length, failed: results.filter(r => !r.ok).length, results,
    totalMs: Math.round(performance.now() - t0),
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'node',
    intl: {timeZone: ro.timeZone, locale: ro.locale, hasLongOffset: true},
  };
}
if (typeof window !== 'undefined') window.runSelftest = runSelftest;
