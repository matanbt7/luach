// Time helpers. Everything is computed in cfg.tzid (the shul's zone), never the device's zone.
// No Node APIs and no "current time" here: the caller always passes the instant in.
// Chromium 90: avoid Intl timeZoneName 'longOffset' (Chrome 95+); offsets come from formatToParts.
import {HDate} from '@hebcal/core';
import type {Civil} from './types';

// Intl.DateTimeFormat construction is expensive; formatters are cached per (kind, zone).
const fmtCache = new Map<string, Intl.DateTimeFormat>();
function cached(kind: string, tzid: string, make: () => Intl.DateTimeFormat): Intl.DateTimeFormat {
  const key = kind + '|' + tzid;
  let f = fmtCache.get(key);
  if (!f) { f = make(); fmtCache.set(key, f); }
  return f;
}
const dtf = (tzid: string): Intl.DateTimeFormat => cached('parts', tzid, () => new Intl.DateTimeFormat('en-US', {
  timeZone: tzid, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit',
}));

/** Civil Y/M/D of an instant in the board's time zone (never trust the PC's own TZ). */
export function civilDateIn(now: Date, tzid: string): Civil {
  const p: Record<string, string> = {};
  for (const x of cached('ymd', tzid, () => new Intl.DateTimeFormat('en-CA', {timeZone: tzid, year: 'numeric', month: '2-digit', day: '2-digit'}))
    .formatToParts(now)) p[x.type] = x.value;
  return {y: +(p.year ?? NaN), m: +(p.month ?? NaN), d: +(p.day ?? NaN)};
}

/** "16:37" in the shul's zone; '—' for a missing/invalid time. */
export function fmtTime(date: Date | null | undefined, tzid: string): string {
  if (!date || isNaN(date.getTime())) return '—';
  return cached('hm', tzid, () => new Intl.DateTimeFormat('he-IL', {timeZone: tzid, hour: '2-digit', minute: '2-digit', hourCycle: 'h23'})).format(date);
}

/**
 * HDate of a civil date. HDate reads a Date's LOCAL Y/M/D; the Date is built at local noon
 * so that a DST jump at local midnight (some zones switch at 00:00) can never shift the day.
 */
export function hdOfCivil({y, m, d}: Civil): HDate {
  return new HDate(new Date(y, m - 1, d, 12));
}

/** Civil date of an HDate (its Gregorian Y/M/D). */
export function civilOfHd(hd: HDate): Civil {
  const g = hd.greg();
  return {y: g.getFullYear(), m: g.getMonth() + 1, d: g.getDate()};
}

/** UTC offset of tzid at an instant, in minutes (Israel winter = 120). */
export function tzOffsetMinutes(at: Date, tzid: string): number {
  const p: Record<string, string> = {};
  for (const x of dtf(tzid).formatToParts(at)) p[x.type] = x.value;
  const asUtc = Date.UTC(+(p.year ?? 0), +(p.month ?? 1) - 1, +(p.day ?? 1), +(p.hour ?? 0) % 24, +(p.minute ?? 0), +(p.second ?? 0));
  const ms = at.getTime() - (at.getTime() % 1000 + 1000) % 1000; // whole seconds, like the formatter
  return Math.round((asUtc - ms) / 60000);
}

/**
 * Instant of a wall-clock time on a civil date in tzid. A time that does not exist
 * (spring-forward gap) resolves forward, an ambiguous one (fall-back) to the earlier instant.
 */
export function zonedTime(civil: Civil, hour: number, minute: number, tzid: string): Date {
  const wall = Date.UTC(civil.y, civil.m - 1, civil.d, hour, minute);
  const offsets = new Set<number>();
  for (const probe of [wall - 86400000, wall, wall + 86400000]) offsets.add(tzOffsetMinutes(new Date(probe), tzid));
  const valid: number[] = [];
  for (const o of offsets) {
    const t = wall - o * 60000;
    if (tzOffsetMinutes(new Date(t), tzid) === o) valid.push(t);
  }
  if (valid.length) return new Date(Math.min(...valid)); // ambiguous -> the earlier instant
  // gap (spring forward): use the offset in force before the jump, i.e. move the time forward
  return new Date(wall - Math.min(...offsets) * 60000);
}

/** Minutes since local midnight of an instant in tzid. */
export function localMinutesOfDay(at: Date, tzid: string): number {
  const p: Record<string, string> = {};
  for (const x of dtf(tzid).formatToParts(at)) p[x.type] = x.value;
  return (+(p.hour ?? 0) % 24) * 60 + +(p.minute ?? 0) + +(p.second ?? 0) / 60;
}

export const addMinutes = (d: Date, m: number): Date => new Date(d.getTime() + m * 60000);

/**
 * "HH:MM" rounded to a whole minute in a chosen direction. fmtTime drops the seconds (= 'down').
 * Use 'up' for a time FROM which something is allowed (nightfall, end of Shabbat), so the board
 * never shows a time earlier than the real one.
 */
export function fmtTimeRounded(date: Date | null | undefined, tzid: string, dir: 'up' | 'down'): string {
  if (!date || isNaN(date.getTime())) return '—';
  if (dir === 'down') return fmtTime(date, tzid);
  return fmtTime(new Date(Math.ceil(date.getTime() / 60000) * 60000), tzid);
}
