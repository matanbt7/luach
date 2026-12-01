import {describe, expect, test} from 'vitest';
import {HDate, months} from '@hebcal/core';
import * as E from '../src/index.ts';
import type {BoardConfig, Civil, PrayerDef} from '../src/index.ts';

const TLV: BoardConfig = {latitude: 32.0809, longitude: 34.7806, tzid: 'Asia/Jerusalem', il: true, nusach: 'sefard'};
const NYC: BoardConfig = {latitude: 40.7128, longitude: -74.006, tzid: 'America/New_York', il: false, nusach: 'ashkenaz'};
const LON: BoardConfig = {latitude: 51.5074, longitude: -0.1278, tzid: 'Europe/London', il: false};

const civ = (hd: HDate): Civil => E.civilOfHd(hd);
const wall = (d: Date, tz: string): number => E.localMinutesOfDay(d, tz);
/** day types without the weekday name (tested separately in 'weekday names') */
const noNames = (a: E.DayType[]): E.DayType[] => a.filter(t => !(E.WEEKDAY_NAMES as readonly string[]).includes(t));

const MINCHA_WEEK: PrayerDef = {name: 'מנחה', dayTypes: ['weekday'], time: {type: 'relative', zman: 'sunset', offsetMin: -15, round: 5, weekFixed: true}};
const MINCHA_DAY: PrayerDef = {name: 'מנחה', dayTypes: ['weekday'], time: {type: 'relative', zman: 'sunset', offsetMin: -15, round: 5}};

describe('dayTypesFor', () => {
  test('examples', () => {
    expect(noNames(E.dayTypesFor({y: 2026, m: 12, d: 4}, TLV))).toEqual(['weekday', 'erevShabbat']); // 24 Kislev: candles tonight, but Chanukah starts tomorrow
    expect(noNames(E.dayTypesFor({y: 2026, m: 12, d: 5}, TLV))).toEqual(['shabbat', 'chanukah']); // 25 Kislev 5787 on Shabbat
    expect(noNames(E.dayTypesFor(civ(new HDate(10, months.TISHREI, 5787)), TLV))).toEqual(['chag', 'fast']);
    expect(noNames(E.dayTypesFor(civ(new HDate(9, months.TISHREI, 5787)), TLV))).toEqual(['weekday', 'erevChag']);
    expect(E.dayTypesFor(civ(new HDate(17, months.TISHREI, 5787)), TLV)).toContain('cholHamoed');
    expect(E.dayTypesFor(civ(new HDate(16, months.TISHREI, 5787)), TLV)).toContain('cholHamoed');
    expect(noNames(E.dayTypesFor(civ(new HDate(16, months.TISHREI, 5787)), NYC))).toEqual(['chag']); // Sukkot II
    expect(noNames(E.dayTypesFor(civ(E.tishaBavDay(5787)), TLV))).toEqual(['weekday', 'fast', 'tishaBav']);
    expect(noNames(E.dayTypesFor(civ(new HDate(1, months.TEVET, 5787)), TLV))).toEqual(['weekday', 'erevShabbat', 'roshChodesh', 'chanukah']); // Fri 11.12.2026
    // Ta'anit Bechorot is not a public fast; Erev Pesach is erevChag
    expect(noNames(E.dayTypesFor(civ(new HDate(14, months.NISAN, 5787)), TLV))).toEqual(['weekday', 'erevChag']);
  });
});

describe('resolvePrayerTimes', () => {
  const defs: PrayerDef[] = [
    {name: 'שחרית', dayTypes: ['weekday'], time: {type: 'fixed', at: '06:30'}},
    {name: 'שחרית', dayTypes: ['roshChodesh', 'chanukah', 'fast'], time: {type: 'fixed', at: '06:15'}},
    {name: 'שחרית', dayTypes: ['shabbat', 'chag'], time: {type: 'fixed', at: '08:00'}},
    {name: 'מנחה', dayTypes: ['weekday'], time: {type: 'fixed', at: '13:30'}},
    {name: 'מנחה', dayTypes: ['erevShabbat', 'erevChag'], time: {type: 'relative', zman: 'sunset', offsetMin: -10}},
    {name: 'מנחה', dayTypes: ['shabbat'], time: {type: 'relative', zman: 'sunset', offsetMin: -40, round: 5}},
    {name: 'ערבית', dayTypes: ['weekday'], time: {type: 'relative', zman: 'tzeit', offsetMin: 5, round: 5}},
  ];

  test('special day replaces the same-named weekday prayer', () => {
    const tue = E.resolvePrayerTimes(defs, {y: 2026, m: 12, d: 1}, TLV);
    expect(tue.map(p => [p.name, p.text, p.dayType])).toEqual([
      ['שחרית', '06:30', 'weekday'], ['מנחה', '13:30', 'weekday'], ['ערבית', tue[2]!.text, 'weekday'],
    ]);
    const fri = E.resolvePrayerTimes(defs, {y: 2026, m: 12, d: 4}, TLV);
    const mincha = fri.find(p => p.name === 'מנחה')!;
    expect(mincha.dayType).toBe('erevShabbat');
    const sunset = E.zmanOn({y: 2026, m: 12, d: 4}, TLV, 'sunset')!;
    expect(mincha.zmanTime).toEqual(sunset);
    expect((sunset.getTime() - mincha.time.getTime()) / 60000).toBeGreaterThanOrEqual(10);
    expect((sunset.getTime() - mincha.time.getTime()) / 60000).toBeLessThan(11);
    const sat = E.resolvePrayerTimes(defs, {y: 2026, m: 12, d: 5}, TLV);
    expect(sat.map(p => p.name)).toEqual(['שחרית', 'מנחה']); // no weekday ערבית on Shabbat
    expect(sat[0]!.text).toBe('08:00');
    const rc = E.resolvePrayerTimes(defs, civ(new HDate(1, months.TEVET, 5787)), TLV);
    expect(rc[0]!.text).toBe('06:15');
    expect(['roshChodesh', 'chanukah']).toContain(rc[0]!.dayType);
    // priority can be overridden
    const p = E.resolvePrayerTimes(defs, {y: 2026, m: 12, d: 4}, TLV, {priority: ['weekday', 'erevShabbat']});
    expect(p.find(x => x.name === 'מנחה')!.text).toBe('13:30');
  });

  test('rounding: "not later than" down, "not before" up, nearest', () => {
    const c = {y: 2026, m: 12, d: 1};
    const ss = E.zmanOn(c, TLV, 'sunset')!, tz = E.zmanOn(c, TLV, 'tzeit')!;
    const mincha = E.resolvePrayerTimes([MINCHA_DAY], c, TLV)[0]!;
    const m = wall(mincha.time, TLV.tzid);
    expect(m % 5).toBe(0);
    expect(mincha.time.getTime()).toBeLessThanOrEqual(ss.getTime() - 15 * 60000);
    expect(mincha.time.getTime()).toBeGreaterThan(ss.getTime() - 20 * 60000);
    const arvit = E.resolvePrayerTimes([defs[6]!], c, TLV)[0]!;
    expect(wall(arvit.time, TLV.tzid) % 5).toBe(0);
    expect(arvit.time.getTime()).toBeGreaterThanOrEqual(tz.getTime() + 5 * 60000);
    expect(arvit.time.getTime()).toBeLessThan(tz.getTime() + 10 * 60000);
    expect(E.roundToLocal(1001, 5, 'nearest')).toBe(1000);
    expect(E.roundToLocal(1003, 5, 'nearest')).toBe(1005);
    expect(E.roundToLocal(1000, 5, 'up')).toBe(1000);
    expect(E.roundToLocal(1000.01, 5, 'up')).toBe(1005);
    expect(E.roundToLocal(1004.999, 5, 'down')).toBe(1000);
    expect(E.roundToLocal(1004.9999999999, 5, 'down')).toBe(1005); // float noise of an exact value
  });

  test('weekFixed: one time for Sunday..Thursday, from the earliest sunset of the week', () => {
    // a week in autumn (sunset getting earlier: Thursday is the earliest)
    const sunday = new HDate(new Date(2026, 10, 1, 12)); // Sun 1.11.2026
    expect(sunday.getDay()).toBe(0);
    const times = [0, 1, 2, 3, 4].map(i => E.resolvePrayerTimes([MINCHA_WEEK], civ(sunday.add(i)), TLV)[0]!);
    const mins = times.map(p => wall(p.time, TLV.tzid));
    expect(new Set(mins).size).toBe(1);
    const thu = civ(sunday.add(4));
    const thuSunset = E.zmanOn(thu, TLV, 'sunset')!;
    expect(mins[0]).toBe(Math.floor((wall(thuSunset, TLV.tzid) - 15) / 5) * 5);
    // a day-by-day definition differs within the same week
    const daily = [0, 4].map(i => wall(E.resolvePrayerTimes([MINCHA_DAY], civ(sunday.add(i)), TLV)[0]!.time, TLV.tzid));
    expect(daily[0]).toBeGreaterThanOrEqual(daily[1]!);
    // 'up' week-fixed uses the LATEST candidate (valid "not before" every day)
    const maariv: PrayerDef = {name: 'ערבית', dayTypes: ['weekday'], time: {type: 'relative', zman: 'tzeit', offsetMin: 0, roundDir: 'up', weekFixed: true}};
    const sunTzeit = wall(E.zmanOn(civ(sunday), TLV, 'tzeit')!, TLV.tzid);
    expect(wall(E.resolvePrayerTimes([maariv], civ(sunday.add(2)), TLV)[0]!.time, TLV.tzid)).toBe(Math.ceil(sunTzeit));
  });

  test('fixed times across DST: Israel spring-forward Friday 26.3.2027', () => {
    const f: PrayerDef[] = [{name: 'שחרית', dayTypes: ['weekday'], time: {type: 'fixed', at: '06:30'}}];
    for (const d of [25, 26, 27, 28]) {
      const r = E.resolvePrayerTimes(f, {y: 2027, m: 3, d}, TLV);
      if (d === 27) { expect(r).toEqual([]); continue; } // Shabbat
      expect(r[0]!.text).toBe('06:30');
    }
    expect(() => E.resolvePrayerTimes([{name: 'x', dayTypes: ['weekday'], time: {type: 'fixed', at: '25:00'}}], {y: 2027, m: 3, d: 25}, TLV)).toThrow();
  });

  test('invariant: sunset-relative prayer with negative offset is never after that day\'s sunset (5785-5787)', () => {
    for (const cfg of [TLV, NYC, LON]) {
      let d = new HDate(1, months.TISHREI, 5785);
      const end = new HDate(1, months.TISHREI, 5788);
      let n = 0;
      for (; d.deltaDays(end) < 0; d = d.next()) {
        const c = civ(d);
        const sunset = E.zmanOn(c, cfg, 'sunset')!;
        for (const def of [MINCHA_WEEK, MINCHA_DAY]) {
          const r = E.resolvePrayerTimes([def], c, cfg, {dayTypes: ['weekday']})[0]!;
          expect(isNaN(r.time.getTime())).toBe(false);
          if (r.time.getTime() > sunset.getTime() - 15 * 60000) {
            throw new Error(`${cfg.tzid} ${d} ${def.time.type} ${r.text} vs sunset ${E.fmtTime(sunset, cfg.tzid)}`);
          }
          n++;
        }
      }
      expect(n).toBeGreaterThan(2000);
    }
  });
});

describe('weekday names', () => {
  const cfg: BoardConfig = {latitude: 32.175, longitude: 34.90694, elevation: 57, useElevation: true, tzid: 'Asia/Jerusalem', il: true, nusach: 'ashkenaz'};
  const defs: PrayerDef[] = [
    {name: 'שחרית', dayTypes: ['weekday'], time: {type: 'fixed', at: '06:30'}},
    {name: 'שחרית', dayTypes: ['monday', 'thursday'], time: {type: 'fixed', at: '06:15'}},
    {name: 'שחרית', dayTypes: ['roshChodesh'], time: {type: 'fixed', at: '06:00'}},
    {name: 'שחרית', dayTypes: ['shabbat'], time: {type: 'fixed', at: '08:00'}},
  ];
  const at = (y: number, m: number, d: number): string => E.resolvePrayerTimes(defs, {y, m, d}, cfg)[0]!.text;
  test('Monday/Thursday beat plain weekday; special days beat weekday names; never on Shabbat', () => {
    expect(at(2026, 11, 30)).toBe('06:15'); // Monday
    expect(at(2026, 12, 1)).toBe('06:30');  // Tuesday
    expect(at(2026, 12, 3)).toBe('06:15');  // Thursday
    expect(at(2026, 12, 5)).toBe('08:00');  // Shabbat: no weekday name
    expect(E.dayTypesFor({y: 2026, m: 12, d: 5}, cfg)).not.toContain('saturday');
    expect(E.dayTypesFor({y: 2026, m: 12, d: 5}, cfg).some(E.isPlainWeekday)).toBe(false);
    // 1 Tevet 5787 (Rosh Chodesh) is Thursday 10.12.2026? find a Monday/Thursday Rosh Chodesh in the year
    let hd = new HDate(1, months.TISHREI, 5787);
    for (let i = 0; i < 385; i++, hd = hd.next()) {
      const g = hd.greg();
      const types = E.dayTypesFor({y: g.getFullYear(), m: g.getMonth() + 1, d: g.getDate()}, cfg);
      if (types.includes('roshChodesh') && (types.includes('monday') || types.includes('thursday')) && !types.includes('chag')) {
        expect(at(g.getFullYear(), g.getMonth() + 1, g.getDate())).toBe('06:00');
        return;
      }
    }
    throw new Error('no Monday/Thursday Rosh Chodesh found');
  });
});
