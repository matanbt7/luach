// Prayer times (זמני תפילות) from the gabbai's definitions. Model: knowledge/11-technical-architecture.md
//   {name: 'מנחה', dayTypes: ['weekday'], time: {type: 'relative', zman: 'sunset', offsetMin: -15, round: 5, roundDir: 'down', weekFixed: true}}
//   {name: 'שחרית', dayTypes: ['weekday'], time: {type: 'fixed', at: '06:30'}}
// Rules (knowledge/13-pitfalls.md):
//  - "not later than" times round DOWN, "not before" times round UP. Default roundDir:
//    offsetMin <= 0 -> 'down' (before/at a zman = a deadline), offsetMin > 0 -> 'up'.
//  - weekFixed: one time for the whole week, from the EARLIEST (down/nearest) or LATEST (up)
//    candidate over Sunday..Thursday of the date's week plus the date itself, so the time is
//    valid on every one of those days (e.g. mincha 15 min before the week's earliest sunset).
//  - A special-day prayer replaces the same-named weekday prayer: per name, the definition whose
//    day type ranks highest in DAY_TYPE_PRIORITY wins.
// Rounding is done on the shul's local wall clock (cfg.tzid), never on the device's clock.
import {flags, getHolidaysOnDate} from '@hebcal/core';
import type {BoardConfig, Civil, ZmanKey} from './types';
import {civilOfHd, fmtTime, hdOfCivil, tzOffsetMinutes, zonedTime} from './time';
import {zmanOn} from './zmanim';
import {chagEventsOn} from './holyWindows';
import {publicFastOn, tishaBavDay} from './dayContext';
import {chanukahDay} from './chanukah';

export type DayType = 'weekday' | 'erevShabbat' | 'shabbat' | 'roshChodesh' | 'cholHamoed'
  | 'erevChag' | 'chag' | 'fast' | 'chanukah' | 'tishaBav' | WeekdayName;
/** A plain weekday by name (only on days that are 'weekday': never on Shabbat or Yom Tov). */
export type WeekdayName = 'sunday' | 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday';
export const WEEKDAY_NAMES: readonly WeekdayName[] = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday'];
/** 'weekday' or a weekday name: an ordinary day (Friday's weekday prayers end before Shabbat). */
export const isPlainWeekday = (t: DayType): boolean => t === 'weekday' || (WEEKDAY_NAMES as readonly string[]).includes(t);

export type PrayerTimeSpec =
  | {type: 'fixed'; at: string}
  | {type: 'relative'; zman: ZmanKey; offsetMin: number; round?: number; roundDir?: 'down' | 'up' | 'nearest'; weekFixed?: boolean};

export interface PrayerDef {
  name: string;
  dayTypes: DayType[];
  time: PrayerTimeSpec;
}

export interface ResolvedPrayer {
  name: string;
  time: Date;
  /** "HH:MM" in cfg.tzid */
  text: string;
  /** the day type through which this definition was chosen */
  dayType: DayType;
  def: PrayerDef;
  /** for relative times: the zman on this date (before offset/rounding), to show beside the time */
  zmanTime?: Date;
}

/** Most specific first. Override with resolvePrayerTimes(..., {priority}). */
export const DAY_TYPE_PRIORITY: readonly DayType[] = [
  'tishaBav', 'chag', 'shabbat', 'cholHamoed', 'fast', 'roshChodesh', 'chanukah', 'erevChag', 'erevShabbat',
  'sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'weekday',
];

/** Day types of a civil date (its daytime Hebrew date), on the shul's schedule. */
export function dayTypesFor(civil: Civil, cfg: BoardConfig): DayType[] {
  const hd = hdOfCivil(civil);
  const evs = getHolidaysOnDate(hd, cfg.il) ?? [];
  const has = (f: number): boolean => evs.some(e => e.getFlags() & f);
  const chag = chagEventsOn(hd, cfg.il).length > 0;
  const shabbat = hd.getDay() === 6;
  const out: DayType[] = [];
  if (!chag && !shabbat) out.push('weekday', WEEKDAY_NAMES[hd.getDay()]!);
  if (hd.getDay() === 5 && !chag) out.push('erevShabbat');
  if (shabbat) out.push('shabbat');
  if (has(flags.ROSH_CHODESH)) out.push('roshChodesh');
  if (has(flags.CHOL_HAMOED)) out.push('cholHamoed');
  if (!chag && chagEventsOn(hd.next(), cfg.il).length > 0) out.push('erevChag');
  if (chag) out.push('chag');
  if (publicFastOn(hd, cfg.il)) out.push('fast');
  if (chanukahDay(hd) != null) out.push('chanukah');
  if (hd.isSameDate(tishaBavDay(hd.getFullYear()))) out.push('tishaBav');
  return out;
}

/** Minutes from local midnight of `civil` to instant t, on the wall clock of tzid (may exceed 1440). */
function wallMinutes(t: Date, civil: Civil, tzid: string): number {
  const wallMs = t.getTime() + tzOffsetMinutes(t, tzid) * 60000;
  return (wallMs - Date.UTC(civil.y, civil.m - 1, civil.d)) / 60000;
}

/** Round a wall-clock minute value to a multiple of `step` minutes. */
export function roundToLocal(minutes: number, step = 1, dir: 'down' | 'up' | 'nearest' = 'down'): number {
  const s = step > 0 ? step : 1;
  const q = minutes / s;
  // tolerate float noise (e.g. 1004.9999999 for an exact 16:45)
  const r = Math.round(q);
  const nq = Math.abs(q - r) < 1e-9 ? r : q;
  return (dir === 'up' ? Math.ceil(nq) : dir === 'nearest' ? Math.round(nq) : Math.floor(nq)) * s;
}

function fromWallMinutes(civil: Civil, minutes: number, tzid: string): Date {
  const whole = Math.floor(minutes);
  return zonedTime(civil, Math.floor(whole / 60), whole % 60, tzid);
}

function resolveTime(spec: PrayerTimeSpec, civil: Civil, cfg: BoardConfig): {time: Date; zmanTime?: Date} {
  if (spec.type === 'fixed') {
    const m = /^(\d{1,2}):(\d{2})$/.exec(spec.at);
    if (!m) throw new Error(`bad fixed time "${spec.at}" (expected HH:MM)`);
    const h = +m[1]!, mi = +m[2]!;
    if (h > 23 || mi > 59) throw new Error(`bad fixed time "${spec.at}"`);
    return {time: zonedTime(civil, h, mi, cfg.tzid)};
  }
  const dir = spec.roundDir ?? (spec.offsetMin > 0 ? 'up' : 'down');
  const candidate = (c: Civil): number | null => {
    const z = zmanOn(c, cfg, spec.zman);
    if (!z || isNaN(z.getTime())) return null;
    return wallMinutes(new Date(z.getTime() + spec.offsetMin * 60000), c, cfg.tzid);
  };
  const zmanTime = zmanOn(civil, cfg, spec.zman) ?? undefined;
  let minutes: number | null;
  if (spec.weekFixed) {
    const hd = hdOfCivil(civil);
    const sunday = hd.getDay() === 0 ? hd : hd.before(0);
    const days: Civil[] = [0, 1, 2, 3, 4].map(i => civilOfHd(sunday.add(i)));
    if (hd.getDay() > 4) days.push(civil);
    const vals = days.map(candidate).filter((v): v is number => v != null);
    minutes = vals.length ? (dir === 'up' ? Math.max(...vals) : Math.min(...vals)) : null;
  } else {
    minutes = candidate(civil);
  }
  if (minutes == null) return {time: new Date(NaN), ...(zmanTime ? {zmanTime} : {})};
  const rounded = roundToLocal(minutes, spec.round ?? 1, dir);
  return {time: fromWallMinutes(civil, rounded, cfg.tzid), ...(zmanTime ? {zmanTime} : {})};
}

/**
 * Resolve prayer definitions for one civil date. dayTypes defaults to dayTypesFor(civil, cfg).
 * Returns one entry per prayer name, sorted by time.
 */
export function resolvePrayerTimes(defs: readonly PrayerDef[], civil: Civil, cfg: BoardConfig,
  opts: {dayTypes?: readonly DayType[]; priority?: readonly DayType[]} = {}): ResolvedPrayer[] {
  const types = opts.dayTypes ?? dayTypesFor(civil, cfg);
  const prio = opts.priority ?? DAY_TYPE_PRIORITY;
  const rank = (t: DayType): number => { const i = prio.indexOf(t); return i < 0 ? prio.length : i; };
  const best = new Map<string, {def: PrayerDef; type: DayType; r: number; order: number}>();
  defs.forEach((def, order) => {
    const matching = def.dayTypes.filter(t => types.includes(t));
    if (!matching.length) return;
    const type = matching.reduce((a, b) => (rank(b) < rank(a) ? b : a));
    const r = rank(type);
    const prev = best.get(def.name);
    if (!prev || r < prev.r) best.set(def.name, {def, type, r, order});
  });
  const out: ResolvedPrayer[] = [];
  for (const {def, type} of best.values()) {
    const {time, zmanTime} = resolveTime(def.time, civil, cfg);
    const p: ResolvedPrayer = {name: def.name, time, text: fmtTime(time, cfg.tzid), dayType: type, def};
    if (zmanTime) p.zmanTime = zmanTime;
    out.push(p);
  }
  return out.sort((a, b) => (a.time.getTime() || 0) - (b.time.getTime() || 0));
}
