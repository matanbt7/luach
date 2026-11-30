// DST transitions 2020-2045: zmanim stay ordered and valid, and the board's Hebrew date flips
// exactly once per civil day. Israel starts DST on a FRIDAY (erev Shabbat), so a bug here
// shows the wrong candle lighting / Hebrew date on the most visible day of the week.
import {describe, expect, test} from 'vitest';
import {HDate} from '@hebcal/core';
import * as E from '../src/index.ts';
import type {BoardConfig, Civil} from '../src/index.ts';

const ZONES: Record<string, BoardConfig> = {
  'Asia/Jerusalem': {latitude: 31.778, longitude: 35.2354, tzid: 'Asia/Jerusalem', il: true, candleLightingMins: 40},
  'America/New_York': {latitude: 40.7128, longitude: -74.006, tzid: 'America/New_York', il: false},
  'Europe/London': {latitude: 51.5074, longitude: -0.1278, tzid: 'Europe/London', il: false},
  'Australia/Melbourne': {latitude: -37.8136, longitude: 144.9631, tzid: 'Australia/Melbourne', il: false},
};

const addDays = (c: Civil, n: number): Civil => {
  const g = new Date(Date.UTC(c.y, c.m - 1, c.d + n));
  return {y: g.getUTCFullYear(), m: g.getUTCMonth() + 1, d: g.getUTCDate()};
};
const dow = (c: Civil): number => new Date(Date.UTC(c.y, c.m - 1, c.d)).getUTCDay();

/** Civil days (in tz) on which the UTC offset changes, 2020-2045. */
function transitionDays(tzid: string): Civil[] {
  const out: Civil[] = [];
  for (let c: Civil = {y: 2020, m: 1, d: 1}; c.y <= 2045; c = addDays(c, 1)) {
    const a = E.tzOffsetMinutes(E.zonedTime(c, 0, 0, tzid), tzid);
    const b = E.tzOffsetMinutes(E.zonedTime(addDays(c, 1), 0, 0, tzid), tzid);
    if (a !== b) out.push(c);
  }
  return out;
}

function checkZmanim(c: Civil, cfg: BoardConfig): void {
  const z = Object.fromEntries(E.zmanimFor(c, cfg).map(x => [x.key, x.time])) as Record<string, Date>;
  for (const [k, t] of Object.entries(z)) {
    expect(isNaN(t.getTime()), `${cfg.tzid} ${JSON.stringify(c)} ${k} invalid`).toBe(false);
    if (k !== 'chatzotNight') expect(E.civilDateIn(t, cfg.tzid), `${k} on the same civil day`).toEqual(c);
  }
  // chatzotNight is the COMING night (midpoint of today's sunset and tomorrow's sunrise), fixed
  // 30.11.2026; hebcal's raw chatzotNight() was the night before.
  const order = ['alot', 'misheyakir', 'sunrise', 'shmaGRA', 'tfilaGRA', 'chatzot', 'minchaGedola', 'minchaKetana', 'plag', 'sunset', 'tzeit', 'chatzotNight'];
  expect(z.tzeitRT!.getTime(), `${cfg.tzid} ${JSON.stringify(c)} tzeitRT < chatzotNight`).toBeLessThan(z.chatzotNight!.getTime());
  for (let i = 1; i < order.length; i++) {
    expect(z[order[i - 1]!]!.getTime(), `${cfg.tzid} ${JSON.stringify(c)} ${order[i - 1]} < ${order[i]}`).toBeLessThan(z[order[i]!]!.getTime());
  }
  // local wall-clock sunset is within 2 hours of the day before (no 1-hour DST double-shift bugs)
  const ss = E.localMinutesOfDay(z.sunset!, cfg.tzid);
  const prev = E.localMinutesOfDay(E.zmanOn(addDays(c, -1), cfg, 'sunset')!, cfg.tzid);
  expect(Math.abs(ss - prev), 'sunset jumps by about 60 minutes at most').toBeLessThan(65);
}

function checkFlipOnce(c: Civil, cfg: BoardConfig): void {
  const start = E.zonedTime(c, 0, 0, cfg.tzid).getTime();
  const end = E.zonedTime(addDays(c, 1), 0, 0, cfg.tzid).getTime();
  const hours = (end - start) / 3600000;
  expect([23, 24, 25]).toContain(hours);
  const civilHd = E.hdOfCivil(c);
  let flips = 0, prev: boolean | null = null, flipAt = 0;
  for (let t = start; t < end; t += 5 * 60000) {
    const e = E.effectiveHebrewDate(new Date(t), cfg);
    expect(e.civil).toEqual(c);
    expect(e.civilHd.isSameDate(civilHd)).toBe(true);
    expect(e.hd.isSameDate(e.afterSwitch ? civilHd.next() : civilHd)).toBe(true);
    if (prev !== null && e.afterSwitch !== prev) { flips++; flipAt = t; }
    if (prev === null) expect(e.afterSwitch, 'not after the switch at midnight').toBe(false);
    prev = e.afterSwitch;
  }
  expect(flips, `${cfg.tzid} ${JSON.stringify(c)} flips`).toBe(1);
  const sw = cfg.hebrewDaySwitch === 'tzeit' ? E.zmanimOn(cfg, civilHd).tzeit(8.5) : E.zmanOn(c, cfg, 'sunset')!;
  expect(flipAt - sw.getTime()).toBeGreaterThanOrEqual(0);
  expect(flipAt - sw.getTime()).toBeLessThan(5 * 60000);
}

describe('DST transitions 2020-2045', () => {
  test('Israel: DST starts on a Friday and ends on a Sunday, every year', () => {
    const days = transitionDays('Asia/Jerusalem');
    expect(days).toHaveLength(2 * 26);
    for (const c of days) expect(dow(c), JSON.stringify(c)).toBe(c.m < 7 ? 5 : 0);
  });

  for (const [tzid, cfg] of Object.entries(ZONES)) {
    test(`${tzid}: zmanim ordered and valid, Hebrew date flips once (sunset and tzeit switch)`, () => {
      const days = transitionDays(tzid);
      expect(days).toHaveLength(2 * 26);
      for (const c of days) {
        for (const d of [addDays(c, -1), c, addDays(c, 1)]) {
          checkZmanim(d, cfg);
          checkFlipOnce(d, cfg);
        }
        checkFlipOnce(c, {...cfg, hebrewDaySwitch: 'tzeit'});
        // board renders on the transition day without throwing and with a sane date
        const b = E.boardData(E.zonedTime(c, 12, 0, tzid), cfg);
        expect(b.civil).toEqual(c);
        expect(b.zmanim.every(z => z.text !== '—')).toBe(true);
      }
    });
  }

  test('Israel spring-forward Friday: candle lighting and Shabbat window are on the right day', () => {
    const cfg = ZONES['Asia/Jerusalem']!;
    for (const c of transitionDays('Asia/Jerusalem').filter(x => x.m < 7)) {
      const fri = E.hdOfCivil(c);
      const sat = fri.next();
      const st = E.shabbatTimes(sat, cfg);
      expect(E.civilDateIn(st.candleLighting!, cfg.tzid)).toEqual(c);
      const ss = E.zmanOn(c, cfg, 'sunset')!;
      const m = (ss.getTime() - st.candleLighting!.getTime()) / 60000;
      expect(m).toBeGreaterThanOrEqual(40);
      expect(m).toBeLessThan(41);
      // in DST (UTC+3) sunset in Jerusalem in late March is after 18:30 local
      expect(E.localMinutesOfDay(ss, cfg.tzid)).toBeGreaterThan(18 * 60 + 30);
      const w = E.holyWindows(sat, sat, cfg)[0]!;
      expect(w.start).toEqual(st.candleLighting);
      expect(w.days[0]!.abs()).toBe(sat.abs()); // (2021: Shabbat + Pesach I)
      expect(sat).toBeInstanceOf(HDate);
    }
  });
});
