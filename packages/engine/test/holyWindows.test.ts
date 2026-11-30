import {describe, expect, test} from 'vitest';
import {HDate, months, isYomTov, isAssurBemlacha} from '@hebcal/core';
import * as E from '../src/index.ts';
import type {BoardConfig, HolyWindow} from '../src/index.ts';

const TLV: BoardConfig = {latitude: 32.0809, longitude: 34.7806, tzid: 'Asia/Jerusalem', il: true, nusach: 'sefard'};
const JLM: BoardConfig = {latitude: 31.778, longitude: 35.2354, tzid: 'Asia/Jerusalem', il: true, nusach: 'ashkenaz', candleLightingMins: 40, walledCity: true};
const NYC: BoardConfig = {latitude: 40.7128, longitude: -74.006, tzid: 'America/New_York', il: false, nusach: 'ashkenaz'};
const KFS: BoardConfig = {latitude: 32.175, longitude: 34.90694, elevation: 57, tzid: 'Asia/Jerusalem', il: true, cityName: 'Kfar Saba', candleLightingMins: 18};

const iso = (hd: HDate): string => { const c = E.civilOfHd(hd); return `${c.y}-${String(c.m).padStart(2, '0')}-${String(c.d).padStart(2, '0')}`; };
const daysOf = (w: HolyWindow): string[] => w.days.map(iso);
const hm = (d: Date, tz = 'Asia/Jerusalem'): string => E.fmtTime(d, tz);
const minutesBetween = (a: Date, b: Date): number => (b.getTime() - a.getTime()) / 60000;
/** the single window containing hd */
const windowAt = (hd: HDate, cfg: BoardConfig, opts = {}): HolyWindow => {
  const ws = E.holyWindows(hd, hd, cfg, opts);
  expect(ws).toHaveLength(1);
  return ws[0]!;
};

describe('holyWindows: golden scenarios', () => {
  test('plain Shabbat, Kfar Saba 4-5.12.2026 vs mako table (candles 16:17, exit 17:15)', () => {
    const w = windowAt(new HDate(new Date(2026, 11, 5, 12)), KFS);
    expect(daysOf(w)).toEqual(['2026-12-05']);
    expect(w.kind).toBe('shabbat');
    expect(w.label).toBe('שבת');
    expect(Math.abs(minutesBetween(w.start, new Date('2026-12-04T14:17:00Z')))).toBeLessThanOrEqual(1);
    expect(Math.abs(minutesBetween(w.end, new Date('2026-12-05T15:15:00Z')))).toBeLessThanOrEqual(1);
    expect(minutesBetween(w.enter, w.start)).toBe(30);
    expect(minutesBetween(w.end, w.exit)).toBe(10);
    // start is exactly shabbatTimes' candle lighting (incl. the manual 18-min recompute in Israel)
    expect(w.start).toEqual(E.shabbatTimes(w.days[0]!, KFS).candleLighting);
  });

  test('Shabbat -> Yom Tov: Pesach 5785 (Sat 12.4 + Sun 13.4.2025); Diaspora adds Pesach II (3 days)', () => {
    const pesach = new HDate(15, months.NISAN, 5785);
    const il = windowAt(pesach, TLV);
    expect(daysOf(il)).toEqual(['2025-04-12', '2025-04-13']);
    expect(il.kind).toBe('mixed');
    expect(il.label).toBe('שבת · פסח א׳');
    const dia = windowAt(pesach, NYC);
    expect(daysOf(dia)).toEqual(['2025-04-12', '2025-04-13', '2025-04-14']);
    expect(dia.kind).toBe('mixed');
    // erev is Friday 11.4: start is Friday's candle lighting
    expect(E.civilDateIn(dia.start, NYC.tzid)).toEqual({y: 2025, m: 4, d: 11});
  });

  test('Yom Tov -> Shabbat: Pesach VII 5782 on Friday 22.4.2022', () => {
    const p7 = new HDate(21, months.NISAN, 5782);
    expect(p7.getDay()).toBe(5);
    const il = windowAt(p7, TLV);
    expect(daysOf(il)).toEqual(['2022-04-22', '2022-04-23']);
    expect(il.label).toBe('פסח ז׳ · שבת');
    const dia = windowAt(p7, NYC);
    expect(daysOf(dia)).toEqual(['2022-04-22', '2022-04-23']); // Pesach VIII is on Shabbat
    expect(dia.label).toBe('פסח ז׳ · פסח ח׳ · שבת');
    expect(dia.kind).toBe('mixed');
  });

  test('Rosh Hashana Thursday-Shabbat (5785): 3 days in Israel too', () => {
    const rh = new HDate(1, months.TISHREI, 5785);
    for (const cfg of [TLV, NYC]) {
      const w = windowAt(rh, cfg);
      expect(daysOf(w)).toEqual(['2024-10-03', '2024-10-04', '2024-10-05']);
      expect(w.kind).toBe('mixed');
      expect(w.label).toBe('ראש השנה · ראש השנה ב׳ · שבת');
      expect(E.civilDateIn(w.start, cfg.tzid)).toEqual({y: 2024, m: 10, d: 2});
    }
  });

  test('Shmini Atzeret 5785 (Thu 24.10.2024): Israel 1 day + separate Shabbat; Diaspora Thu-Fri-Shabbat', () => {
    const sa = new HDate(22, months.TISHREI, 5785);
    const il = E.holyWindows(sa, sa.add(2), TLV);
    expect(il.map(daysOf)).toEqual([['2024-10-24'], ['2024-10-26']]);
    expect(il.map(w => w.kind)).toEqual(['yomtov', 'shabbat']);
    expect(il[0]!.label).toBe('שמיני עצרת');
    const dia = E.holyWindows(sa, sa.add(2), NYC);
    expect(dia.map(daysOf)).toEqual([['2024-10-24', '2024-10-25', '2024-10-26']]);
    expect(dia[0]!.label).toBe('שמיני עצרת · שמחת תורה · שבת');
  });

  test('Yom Kippur on Shabbat (5785, 12.10.2024): one day, kind mixed', () => {
    const yk = new HDate(10, months.TISHREI, 5785);
    expect(yk.getDay()).toBe(6);
    const w = windowAt(yk, JLM);
    expect(daysOf(w)).toEqual(['2024-10-12']);
    expect(w.kind).toBe('mixed');
    expect(w.label).toBe('יום כיפור · שבת');
    // Jerusalem 40 minutes
    const sunset = E.zmanimOn(JLM, yk.prev()).sunset();
    expect(minutesBetween(w.start, sunset)).toBeGreaterThanOrEqual(40);
    expect(minutesBetween(w.start, sunset)).toBeLessThan(41);
  });

  test('Yom Tov alone: Shavuot 5785 (Mon 2.6.2025) Israel 1 day, Diaspora 2 days', () => {
    const sh = new HDate(6, months.SIVAN, 5785);
    expect(daysOf(windowAt(sh, TLV))).toEqual(['2025-06-02']);
    expect(windowAt(sh, TLV).kind).toBe('yomtov');
    expect(daysOf(windowAt(sh, NYC))).toEqual(['2025-06-02', '2025-06-03']);
  });

  test('exit methods', () => {
    const sat = new HDate(new Date(2026, 11, 5, 12));
    const z = E.zmanimOn(KFS, sat);
    expect(windowAt(sat, KFS, {exitMethod: 'deg85'}).end).toEqual(z.tzeit(8.5));
    expect(windowAt(sat, KFS, {exitMethod: 'rt72'}).end).toEqual(E.shabbatTimes(sat, KFS).havdalahRabbeinuTam);
    expect(minutesBetween(z.sunset(), windowAt(sat, KFS, {exitMethod: 'orHachaim30'}).end)).toBe(30);
    expect(minutesBetween(z.sunset(), windowAt(sat, KFS, {exitMethod: {mins: 50}}).end)).toBe(50);
    expect(windowAt(sat, KFS, {exitMethod: {deg: 7.083}}).end).toEqual(z.tzeit(7.083));
    // default follows cfg.havdalahMins
    expect(minutesBetween(z.sunset(), windowAt(sat, {...KFS, havdalahMins: 42}).end)).toBe(42);
    const w = windowAt(sat, KFS, {enterLeadMin: 60, exitLagMin: 0});
    expect(minutesBetween(w.enter, w.start)).toBe(60);
    expect(w.exit).toEqual(w.end);
  });

  test('earlyShabbatEnter: used only on that Friday and only if earlier', () => {
    const sat = new HDate(new Date(2026, 11, 5, 12));
    const early = new Date('2026-12-04T13:00:00Z'); // Friday 15:00 Israel
    expect(windowAt(sat, KFS, {earlyShabbatEnter: early}).enter).toEqual(early);
    const thursday = new Date('2026-12-03T13:00:00Z');
    expect(minutesBetween(windowAt(sat, KFS, {earlyShabbatEnter: thursday}).enter, windowAt(sat, KFS).start)).toBe(30);
    const late = new Date('2026-12-04T14:10:00Z'); // after start - 30
    expect(windowAt(sat, KFS, {earlyShabbatEnter: late}).enter).toEqual(windowAt(sat, KFS).enter);
    // a Yom Tov run that does not start on Shabbat ignores it
    const sh = new HDate(6, months.SIVAN, 5785);
    const erevNoon = E.zonedTime(E.civilOfHd(sh.prev()), 12, 0, TLV.tzid);
    expect(windowAt(sh, TLV, {earlyShabbatEnter: erevNoon}).enter).toEqual(windowAt(sh, TLV).enter);
  });

  test('english labels', () => {
    const w = windowAt(new HDate(1, months.TISHREI, 5785), {...TLV, locale: 'en'});
    expect(w.label).toBe('Rosh Hashana · Rosh Hashana II · Shabbat');
  });
});

describe('holyWindows: invariants 5770-5810, Israel and Diaspora', () => {
  for (const cfg of [TLV, NYC]) {
    test(`${cfg.il ? 'Israel' : 'Diaspora'}`, () => {
      const from = new HDate(1, months.TISHREI, 5770);
      const to = new HDate(1, months.TISHREI, 5811).prev();
      const ws = E.holyWindows(from, to, cfg);
      const loc = E.makeLocation(cfg);
      expect(ws.length).toBeGreaterThan(41 * 55); // ~52 Shabbatot + Yom Tov runs per year
      const contain = new Map<number, number>();
      for (let i = 0; i < ws.length; i++) {
        const w = ws[i]!;
        const first = w.days[0]!, last = w.days[w.days.length - 1]!;
        // 1..3 consecutive melacha days, bounded by non-melacha days
        expect(w.days.length).toBeGreaterThanOrEqual(1);
        expect(w.days.length).toBeLessThanOrEqual(3);
        w.days.forEach((d, k) => {
          expect(E.isMelachaDay(d, cfg.il)).toBe(true);
          if (k) expect(d.deltaDays(w.days[k - 1]!)).toBe(1);
          contain.set(d.abs(), (contain.get(d.abs()) ?? 0) + 1);
        });
        expect(E.isMelachaDay(first.prev(), cfg.il)).toBe(false);
        expect(E.isMelachaDay(last.next(), cfg.il)).toBe(false);
        // enter < start < first sunset < last motzaei <= exit
        const erevSunset = E.zmanimOn(cfg, first.prev()).sunset();
        const lastSunset = E.zmanimOn(cfg, last).sunset();
        expect(w.enter.getTime()).toBeLessThan(w.start.getTime());
        expect(w.start.getTime()).toBeLessThan(erevSunset.getTime());
        // hebcal floors candle lighting to the minute: up to 1 minute more than the custom
        expect(minutesBetween(w.start, erevSunset)).toBeLessThan((cfg.il ? 20 : 18) + 1);
        expect(minutesBetween(w.start, erevSunset)).toBeGreaterThanOrEqual(cfg.il ? 20 : 18);
        expect(erevSunset.getTime()).toBeLessThan(w.end.getTime());
        expect(lastSunset.getTime()).toBeLessThan(w.end.getTime());
        expect(w.end.getTime()).toBeLessThanOrEqual(w.exit.getTime());
        // no overlap with the next window
        const next = ws[i + 1];
        if (next) expect(w.exit.getTime()).toBeLessThan(next.enter.getTime());
        // a window starting on Shabbat starts at shabbatTimes' candle lighting
        if (first.getDay() === 6) expect(w.start).toEqual(E.shabbatTimes(first, cfg).candleLighting);
        // independent cross-check with hebcal isAssurBemlacha (sunset .. tzeit 8.5)
        const noon = (hd: HDate): Date => E.zonedTime(E.civilOfHd(hd), 12, 0, cfg.tzid);
        expect(isAssurBemlacha(noon(first.prev()), loc, false)).toBe(false);
        for (const d of w.days) expect(isAssurBemlacha(noon(d), loc, false)).toBe(true);
        expect(isAssurBemlacha(new Date(erevSunset.getTime() + 60000), loc, false)).toBe(true);
        expect(isAssurBemlacha(new Date(w.end.getTime() - 60000), loc, false)).toBe(true);
        expect(isAssurBemlacha(new Date(w.end.getTime() + 60000), loc, false)).toBe(false);
      }
      // every Shabbat / Yom Tov day of the range is in exactly one window
      for (let d = from; d.deltaDays(to) <= 0; d = d.next()) {
        expect(contain.get(d.abs()) ?? 0, d.toString()).toBe(E.isMelachaDay(d, cfg.il) ? 1 : 0);
      }
      // Yom Tov days per year from hebcal CHAG flags (cross-checked with isYomTov)
      for (let y = 5770; y <= 5810; y++) {
        let chag = 0, yt = 0;
        let d = new HDate(1, months.TISHREI, y);
        for (let i = 0; i < HDate.daysInYear(y); i++, d = d.next()) {
          if (E.chagEventsOn(d, cfg.il).length) chag++;
          if (isYomTov(d, cfg.il)) yt++;
        }
        // Israel: RH I, RH II, YK, Sukkot I, Shmini Atzeret, Pesach I, Pesach VII, Shavuot = 8
        // Diaspora: + Sukkot II, Simchat Torah, Pesach II, Pesach VIII, Shavuot II = 13
        expect(chag, `${y}`).toBe(cfg.il ? 8 : 13);
        expect(yt, `${y}`).toBe(chag);
      }
    });
  }
});

describe('holyWindows: candle minutes', () => {
  test('Jerusalem 40 / Kfar Saba 18 / default 20 in Israel (hebcal 18->20 override is undone)', () => {
    const sat = new HDate(new Date(2026, 11, 5, 12));
    const fri = sat.prev();
    for (const [cfg, mins] of [[JLM, 40], [KFS, 18], [TLV, 20]] as const) {
      const w = windowAt(sat, cfg);
      const ss = E.zmanimOn(cfg, fri).sunset();
      const m = minutesBetween(w.start, ss);
      expect(m, `${hm(w.start)} vs sunset ${hm(ss)}`).toBeGreaterThanOrEqual(mins);
      expect(m).toBeLessThan(mins + 1);
    }
  });
});
