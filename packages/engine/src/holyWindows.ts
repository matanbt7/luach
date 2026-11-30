// Shabbat / Yom Tov "holy windows": the time spans in which the board must be in Shabbat mode
// (no rotating ads, no donation QR, no motion-triggered content: see knowledge/10).
//
// A run = consecutive Hebrew days on which melacha is forbidden: Shabbat, or a day that hebcal
// flags CHAG for the shul's schedule (cfg.il). Yom Kippur is CHAG. Chol HaMoed is not.
// start = candle lighting of the erev (manual minutes, exactly as shabbatTimes computes it)
// end   = motzaei of the run's last day, by exitMethod
// enter = start - enterLeadMin (or earlyShabbatEnter, if earlier), exit = end + exitLagMin.
import {flags, getHolidaysOnDate} from '@hebcal/core';
import type {HDate, HolidayEvent} from '@hebcal/core';
import type {BoardConfig} from './types';
import {zmanimOn} from './location';
import {candleLightingOn} from './shabbat';
import {addMinutes, civilDateIn, civilOfHd} from './time';
import {hebcalLocale, langOf} from './text';

export type ExitMethod = 'deg85' | 'rt72' | 'orHachaim30' | {deg: number} | {mins: number};

export interface HolyWindowOptions {
  /** minutes before candle lighting to switch the screen into Shabbat mode (default 30) */
  enterLeadMin?: number;
  /** minutes after motzaei to switch back (default 10) */
  exitLagMin?: number;
  /** default: {mins: cfg.havdalahMins} if set, else {deg: cfg.havdalahDeg ?? 8.5} */
  exitMethod?: ExitMethod;
  /**
   * Early Shabbat (e.g. from plag). Used as `enter` for a run that starts on Shabbat when it
   * falls on that Friday (civil date in cfg.tzid) and is earlier than start - enterLeadMin.
   */
  earlyShabbatEnter?: Date;
}

export interface HolyWindow {
  /** screen switches to Shabbat mode */
  enter: Date;
  /** screen switches back */
  exit: Date;
  /** candle lighting of the erev */
  start: Date;
  /** motzaei of the last day by exitMethod */
  end: Date;
  /** 'mixed' = the run contains a Shabbat AND a Yom Tov day (including Yom Tov on Shabbat) */
  kind: 'shabbat' | 'yomtov' | 'mixed';
  /** Hebrew days of the run, in order (1..3) */
  days: HDate[];
  label: string;
}

/** CHAG-flagged hebcal events (melacha forbidden) on this Hebrew date for the schedule. */
export function chagEventsOn(hd: HDate, il: boolean): HolidayEvent[] {
  return (getHolidaysOnDate(hd, il) ?? []).filter(e => e.getFlags() & flags.CHAG);
}

/** Shabbat or CHAG (Yom Tov, Yom Kippur) on this schedule. */
export function isMelachaDay(hd: HDate, il: boolean): boolean {
  return hd.getDay() === 6 || chagEventsOn(hd, il).length > 0;
}

function defaultExit(cfg: BoardConfig): ExitMethod {
  if (cfg.havdalahMins != null) return {mins: cfg.havdalahMins};
  return {deg: cfg.havdalahDeg ?? 8.5};
}

/** Motzaei Shabbat/Yom Tov of Hebrew day `hd` by method. */
export function motzaei(hd: HDate, cfg: BoardConfig, method: ExitMethod): Date {
  const z = zmanimOn(cfg, hd);
  if (method === 'deg85') return z.tzeit(8.5);
  if (method === 'rt72') return z.sunsetOffset(72, false);
  if (method === 'orHachaim30') return addMinutes(z.sunset(), 30);
  if ('deg' in method) return z.tzeit(method.deg);
  return addMinutes(z.sunset(), method.mins);
}

const sameCivil = (a: {y: number; m: number; d: number}, b: {y: number; m: number; d: number}): boolean =>
  a.y === b.y && a.m === b.m && a.d === b.d;

/** All holy windows that include at least one day in [fromHd, toHd] (whole runs, even if they extend past the range). */
export function holyWindows(fromHd: HDate, toHd: HDate, cfg: BoardConfig, opts: HolyWindowOptions = {}): HolyWindow[] {
  const {enterLeadMin = 30, exitLagMin = 10, earlyShabbatEnter} = opts;
  const exitMethod = opts.exitMethod ?? defaultExit(cfg);
  const lang = langOf(cfg);
  const loc = hebcalLocale(lang);
  const shabbatWord = lang === 'en' ? 'Shabbat' : 'שבת';

  // a run is at most 3 days, so scanning 3 days either side finds every intersecting run whole
  const runs: HDate[][] = [];
  let cur: HDate[] = [];
  const last = toHd.add(3);
  for (let d = fromHd.subtract(3); d.deltaDays(last) <= 0; d = d.next()) {
    if (isMelachaDay(d, cfg.il)) cur.push(d);
    else if (cur.length) { runs.push(cur); cur = []; }
  }
  if (cur.length) runs.push(cur);

  const out: HolyWindow[] = [];
  for (const days of runs) {
    if (!days.some(d => d.deltaDays(fromHd) >= 0 && d.deltaDays(toHd) <= 0)) continue;
    const first = days[0]!, lastDay = days[days.length - 1]!;
    const erev = first.prev();
    const start = candleLightingOn(erev, cfg);
    const end = motzaei(lastDay, cfg, exitMethod);
    let enter = addMinutes(start, -enterLeadMin);
    if (earlyShabbatEnter && first.getDay() === 6 && earlyShabbatEnter.getTime() < enter.getTime()
      && sameCivil(civilDateIn(earlyShabbatEnter, cfg.tzid), civilOfHd(erev))) enter = earlyShabbatEnter;
    const exit = addMinutes(end, exitLagMin);

    const hasShabbat = days.some(d => d.getDay() === 6);
    const names: string[] = [];
    let hasYt = false;
    for (const d of days) {
      const chag = chagEventsOn(d, cfg.il);
      if (chag.length) hasYt = true;
      for (const e of chag) {
        const n = e.render(loc).replace(/\s\d{4}$/, ''); // "ראש השנה 5787" -> "ראש השנה"
        if (!names.includes(n)) names.push(n);
      }
      if (d.getDay() === 6 && !names.includes(shabbatWord)) names.push(shabbatWord);
    }
    out.push({
      enter, exit, start, end,
      kind: hasShabbat && hasYt ? 'mixed' : hasYt ? 'yomtov' : 'shabbat',
      days, label: names.join(' · '),
    });
  }
  return out;
}
