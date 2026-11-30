// Golden cases + 40-year invariants, ported from lab/test-engine.mjs (node:test -> vitest).
// Golden values come from published luachot; do not edit them to make a change pass.
import {test} from 'vitest';
import assert from 'node:assert/strict';
import {HDate, months} from '@hebcal/core';
import * as E from '../src/index.ts';
import type {BoardConfig} from '../src/index.ts';

const JLM: BoardConfig = {latitude: 31.778, longitude: 35.2354, tzid: 'Asia/Jerusalem', il: true, nusach: 'ashkenaz', candleLightingMins: 40, walledCity: true};
const TLV: BoardConfig = {latitude: 32.0809, longitude: 34.7806, tzid: 'Asia/Jerusalem', il: true, nusach: 'sefard'};
const NYC: BoardConfig = {latitude: 40.7128, longitude: -74.006, tzid: 'America/New_York', il: false, nusach: 'ashkenaz'};

/** wall-clock time in a zone -> Date */
function at(iso: string, tzid: string): Date {
  const g = new Date(iso + 'Z');
  const m = new Intl.DateTimeFormat('en-US', {timeZone: tzid, timeZoneName: 'longOffset'}).format(g).match(/GMT([+-])(\d\d):?(\d\d)?/);
  const off = m ? (m[1] === '-' ? -1 : 1) * (parseInt(m[2]!) * 60 + parseInt(m[3] || '0')) : 0;
  return new Date(g.getTime() - off * 60000);
}
const board = (iso: string, cfg: BoardConfig) => E.boardData(at(iso, cfg.tzid), cfg);

test('Hebrew date flips after sunset', () => {
  assert.equal(board('2026-11-29T12:00', JLM).hebrewDate, 'י״ט כסלו תשפ״ז');
  assert.equal(board('2026-11-29T21:00', JLM).hebrewDate, 'כ׳ כסלו תשפ״ז');
});

test('Chanukah: Al HaNissim only from the night of 25 Kislev; candles on the evening of 24 Kislev', () => {
  const day = board('2026-12-04T12:00', NYC), night = board('2026-12-04T19:00', NYC);
  assert.equal(day.tefillah.alHanisim, false);
  assert.equal(day.chanukahCandlesTonight, 1);
  assert.equal(night.tefillah.alHanisim, true);
  assert.deepEqual(board('2026-12-04T12:00', NYC).shabbat.titles, ['שבת חנוכה']);
});

test('Tal uMatar Diaspora: Maariv Dec 4, or Dec 5 before a civil leap year', () => {
  assert.equal(board('2026-12-04T12:00', NYC).tefillah.talUmatar, false);
  assert.equal(board('2026-12-04T20:00', NYC).tefillah.talUmatar, true);  // 2027 not leap
  assert.equal(board('2027-12-04T20:00', NYC).tefillah.talUmatar, false); // 2028 leap
  assert.equal(board('2027-12-05T20:00', NYC).tefillah.talUmatar, true);
});

test('Tal uMatar Israel: from Maariv of 7 Cheshvan', () => {
  // 7 Cheshvan 5787 = Sat 17 Oct 2026 -> Maariv Friday night 16 Oct
  assert.equal(E.tefillah(new HDate(6, months.CHESHVAN, 5787), TLV).talUmatar, false);
  assert.equal(E.tefillah(new HDate(7, months.CHESHVAN, 5787), TLV).talUmatar, true);
  assert.equal(E.tefillah(new HDate(14, months.NISAN, 5787), TLV).talUmatar, true);
  assert.equal(E.tefillah(new HDate(15, months.NISAN, 5787), TLV).talUmatar, false);
});

test('Mashiv HaRuach window with Musaf notes', () => {
  assert.equal(E.tefillah(new HDate(21, months.TISHREI, 5787), TLV).mashivHaruach, 'מוריד הטל');
  const sa = E.tefillah(new HDate(22, months.TISHREI, 5787), TLV);
  assert.equal(sa.mashivHaruach, 'משיב הרוח ומוריד הגשם');
  assert.equal(sa.mashivHaruachNote, 'מתחילים במוסף');
  assert.equal(E.tefillah(new HDate(15, months.NISAN, 5787), TLV).mashivHaruachNote, 'מפסיקים במוסף');
  assert.equal(E.tefillah(new HDate(16, months.NISAN, 5787), TLV).mashivHaruach, 'מוריד הטל');
});

test('Aneinu on fasts but not Ta\'anit Bechorot', () => {
  assert.equal(E.tefillah(new HDate(17, months.TAMUZ, 5787), TLV).aneinu, true);
  assert.equal(E.tefillah(new HDate(14, months.NISAN, 5787), NYC).aneinu, false);
  assert.equal(E.tefillah(new HDate(9, months.AV, 5787), TLV).aneinu, true);
});

test('Purim: Al HaNissim on 14 Adar, Jerusalem on 15 Adar (Adar II in a leap year)', () => {
  assert.equal(E.tefillah(new HDate(14, months.ADAR_II, 5787), TLV).alHanisim, true);
  assert.equal(E.tefillah(new HDate(15, months.ADAR_II, 5787), TLV).alHanisim, false);
  assert.equal(E.tefillah(new HDate(15, months.ADAR_II, 5787), JLM).alHanisim, true);
  assert.equal(E.tefillah(new HDate(14, months.ADAR_I, 5787), TLV).alHanisim, false); // Purim Katan
});

test('Shabbat Mevarchim Tevet 5787: 2 days Rosh Chodesh + molad', () => {
  const m = board('2026-11-29T12:00', JLM).shabbat.mevarchim!;
  assert.equal(m.announcement, 'ראש חודש טבת יהיה ביום חמישי וביום שישי');
  assert.equal(m.molad.short, 'יום רביעי 11:11 ו-4 חלקים');
});

test('Omer text by nusach, next day at night', () => {
  assert.equal(E.omerFor(new HDate(16, months.NISAN, 5787), 'ashkenaz')!.text, 'היום יום אחד בעומר');
  assert.equal(E.omerFor(new HDate(16, months.NISAN, 5787), 'sefard')!.text, 'היום יום אחד לעומר');
  assert.equal(board('2027-04-23T19:30', JLM).omer!.day, 2);
  assert.equal(E.omerFor(new HDate(6, months.SIVAN, 5787)), null);
});

test('Haftarah: Sephardi differs on Shekalim', () => {
  const s = board('2027-03-04T12:00', TLV).shabbat;
  assert.match(s.haftaraSefard!, /יא:יז/);
  assert.match(s.haftaraAshkenaz!, /יב:א/);
});

test('Invariants for 5770-5810, Israel and Diaspora', () => {
  for (const cfg of [TLV, NYC]) {
    for (let y = 5770; y <= 5810; y++) {
      let alHanisim = 0, yaaleh = 0, talRuns = 0, prevTal: boolean | null = null;
      const days = HDate.daysInYear(y);
      let hd = new HDate(1, months.TISHREI, y);
      for (let i = 0; i < days; i++, hd = hd.next()) {
        const t = E.tefillah(hd, cfg);
        if (t.alHanisim) alHanisim++;
        if (t.yaalehVeyavo) yaaleh++;
        if (prevTal !== null && t.talUmatar !== prevTal) talRuns++;
        prevTal = t.talUmatar;
      }
      assert.equal(alHanisim, 9, `al hanisim days ${y}`);          // 8 Chanukah + Purim
      assert.equal(talRuns, 2, `tal umatar is one block ${y}`);  // off -> on -> off
      assert.ok(yaaleh >= (cfg.il ? 30 : 34), `yaaleh veyavo ${y}: ${yaaleh}`);
    }
  }
});

// ---------------- Israeli cities (Kfar Saba, Beit She'an): golden values from published luachot
const KFS: BoardConfig = {latitude: 32.175, longitude: 34.90694, elevation: 57, tzid: 'Asia/Jerusalem', il: true, cityName: 'Kfar Saba'};
const BSH: BoardConfig = {latitude: 32.49658, longitude: 35.4965, elevation: -120, tzid: 'Asia/Jerusalem', il: true, cityName: 'Beit Shean'};
const hm = (d: Date | null) => new Intl.DateTimeFormat('en-GB', {timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).format(d!);
const minDiff = (d: Date | null, s: string) => { const [h, m] = hm(d).split(':').map(Number); const [h2, m2] = s.split(':').map(Number); return Math.abs(h! * 60 + m! - h2! * 60 - m2!); };

test('Negative elevation (Beit She\'an -120 m) does not crash', () => {
  assert.doesNotThrow(() => board('2026-11-30T12:00', BSH));
  assert.doesNotThrow(() => board('2026-11-30T12:00', {...BSH, useElevation: true}));
});

test('Or HaChaim profile matches karvenu.co.il (30.11.2026) within 1 min', () => {
  const ref: Record<string, [BoardConfig, Record<string, string>]> = {
    KFS: [KFS, {alot: '05:20', misheyakir: '05:25', sunrise: '06:21', shmaMGA: '08:24', shmaGRA: '08:55', tfilaMGA: '09:26', tfilaGRA: '09:46', chatzot: '11:29', minchaGedola: '11:59', minchaKetana: '14:28', plag: '15:44', sunset: '16:37', tzeit: '16:48', tzeitRT: '17:38'}],
    BSH: [BSH, {alot: '05:20', misheyakir: '05:25', sunrise: '06:21', shmaMGA: '08:23', shmaGRA: '08:54', tfilaMGA: '09:24', tfilaGRA: '09:45', chatzot: '11:27', minchaGedola: '11:57', minchaKetana: '14:25', plag: '15:40', sunset: '16:32', tzeit: '16:44', tzeitRT: '17:34'}],
  };
  for (const [name, [cfg, exp]] of Object.entries(ref)) {
    const zs = E.zmanimFor({y: 2026, m: 11, d: 30}, {...cfg, useElevation: true, zmanimProfile: 'orHachaim'});
    for (const [k, v] of Object.entries(exp)) {
      const z = zs.find(x => x.key === k);
      assert.ok(minDiff(z!.time, v) <= 1, `${name} ${k}: ${hm(z!.time)} vs ${v}`);
    }
  }
});

test('Shabbat times match mako table (4-5.12.2026) with 18 min candles', () => {
  for (const [cfg, candle, exit, rt] of <[BoardConfig, string, string, string][]>[[KFS, '16:17', '17:15', '17:47'], [BSH, '16:14', '17:12', '17:44']]) {
    const s = E.shabbatTimes(new HDate(new Date(2026, 11, 5)), {...cfg, candleLightingMins: 18});
    assert.ok(minDiff(s.candleLighting, candle) <= 1, `${cfg.cityName} candle ${hm(s.candleLighting)} vs ${candle}`);
    assert.ok(minDiff(s.havdalah, exit) <= 1, `${cfg.cityName} exit ${hm(s.havdalah)} vs ${exit}`);
    assert.ok(minDiff(s.havdalahRabbeinuTam, rt) <= 1, `${cfg.cityName} RT ${hm(s.havdalahRabbeinuTam)} vs ${rt}`);
  }
});
