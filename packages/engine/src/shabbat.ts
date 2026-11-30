import './polyfills'; // must stay first: shims structuredClone for @hebcal/leyning (Chromium < 98)
import {HDate, HebrewCalendar, Zmanim, flags, getHolidaysOnDate} from '@hebcal/core';
import type {CalOptions, Event, TimedEvent} from '@hebcal/core';
import {getLeyningOnDate} from '@hebcal/leyning';
import type {Leyning} from '@hebcal/leyning';
import type {BoardConfig} from './types';
import {makeLocation, useElev} from './location';
import {hebcalLocale, langOf, stripNikud} from './text';
import {chanukahDay} from './chanukah';

/** Upcoming Shabbat (today if today is Shabbat). */
export function upcomingShabbat(hd: HDate): HDate {
  return hd.getDay() === 6 ? hd : hd.onOrAfter(6);
}

type ShabbatLeyning = Partial<Pick<Leyning, 'haftara' | 'sephardic' | 'reason' | 'summary' | 'name'>> & {chabad?: string};

function haftaraFor(leyning: ShabbatLeyning | undefined, nusach: BoardConfig['nusach']): string | null {
  if (!leyning) return null;
  if (nusach === 'chabad' && leyning.chabad) return leyning.chabad;
  if ((nusach === 'sefard' || nusach === 'edot' || nusach === 'teiman') && leyning.sephardic) return leyning.sephardic;
  return leyning.haftara ?? null;
}

export interface ShabbatReading {
  /** null when a Yom Tov replaces the parsha */
  parsha: string | null;
  readingName: string | null;
  torah: string | null;
  haftara: string | null;
  haftaraAshkenaz: string | undefined;
  haftaraSefard: string | undefined;
  haftaraChabad: string | undefined;
  reason: Record<string, string>;
  specialShabbat: string[];
}

/** Parsha/holiday name, Torah reading and haftarah for a Shabbat. */
export function shabbatReading(sat: HDate, cfg: BoardConfig): ShabbatReading {
  const lang = langOf(cfg);
  const loc = hebcalLocale(lang);
  // 'he-x-NoNikud' gives book/verse text in plain Hebrew; ley.name.he always has nikud.
  const ley = getLeyningOnDate(sat, cfg.il, false, loc) as ShabbatLeyning | undefined;
  const parshaEv = HebrewCalendar.calendar({start: sat, end: sat, sedrot: true, il: cfg.il, noHolidays: true})
    .find(e => e.getFlags() & flags.PARSHA_HASHAVUA);
  const hol = getHolidaysOnDate(sat, cfg.il) ?? [];
  const special = hol.filter(e => e.getFlags() & flags.SPECIAL_SHABBAT);
  // when a holiday replaces the parsha, name it from the core event (correct plain spelling:
  // stripping nikud from "חֹל" gives the wrong "חל")
  const holidayName = hol.find(e => e.getFlags() & (flags.CHAG | flags.CHOL_HAMOED))?.render(loc);
  const leyName = ley?.name ? (lang === 'en' ? ley.name.en : stripNikud(ley.name.he)) : null;
  return {
    parsha: parshaEv ? parshaEv.render(loc) : null,
    readingName: parshaEv ? parshaEv.render(loc) : (holidayName ?? (ley ? leyName : null)),
    torah: ley ? stripNikud(ley.summary as string) : null,
    haftara: stripNikud(haftaraFor(ley, cfg.nusach)),
    haftaraAshkenaz: stripNikud(ley?.haftara),
    haftaraSefard: stripNikud(ley?.sephardic ?? ley?.haftara),
    haftaraChabad: stripNikud(ley?.chabad ?? ley?.haftara),
    reason: ley?.reason ?? {},
    specialShabbat: special.map(e => e.render(loc)),
  };
}

export interface ShabbatTimes {
  candleLighting: Date | null;
  /** hebcal's havdalah: rounded to the NEAREST minute (can be up to 30 s before nightfall). Kept for compatibility. */
  havdalah: Date | null;
  /** exact end of Shabbat by cfg (havdalahMins, else havdalahDeg / 8.5 degrees). Display with fmtTimeRounded(.., 'up'). */
  havdalahExact: Date;
  havdalahRabbeinuTam: Date;
}

function candleOpts(cfg: BoardConfig, start: HDate, end: HDate): CalOptions {
  const opts: CalOptions = {
    start, end, location: makeLocation(cfg), candlelighting: true, il: cfg.il,
    noHolidays: false, useElevation: !!cfg.useElevation,
  };
  if (cfg.candleLightingMins != null) opts.candleLightingMins = cfg.candleLightingMins;
  if (cfg.havdalahMins != null) opts.havdalahMins = cfg.havdalahMins;
  else if (cfg.havdalahDeg != null) opts.havdalahDeg = cfg.havdalahDeg;
  return opts;
}

/**
 * hebcal QUIRK: in Israel candleLightingMins === 18 is silently replaced by the Israeli default
 * (20, or 40/30 only when the city NAME is exactly 'Jerusalem'/'Haifa' or by geonameid).
 * So recompute every pre-sunset lighting ourselves from the configured minutes.
 * (A lighting after nightfall, e.g. Yom Tov sheni / motzaei Shabbat, is kept from hebcal.)
 */
function fixCandleTime(candles: TimedEvent | undefined, cfg: BoardConfig): Date | null {
  let candleTime: Date | null = candles?.eventTime ?? null;
  if (candles && candleTime && cfg.candleLightingMins != null) {
    const zc = new Zmanim(makeLocation(cfg), candles.getDate(), useElev(cfg));
    if (candleTime.getTime() < zc.sunset().getTime()) candleTime = zc.sunsetOffset(-Math.abs(cfg.candleLightingMins), true); // floors to the minute
  }
  return candleTime;
}

const isCandles = (e: Event): e is TimedEvent => e.getDesc() === 'Candle lighting';

/** Candle lighting (Friday / Erev Yom Tov) and havdalah for the coming Shabbat. */
export function shabbatTimes(sat: HDate, cfg: BoardConfig): ShabbatTimes {
  const evs = HebrewCalendar.calendar(candleOpts(cfg, sat.prev(), sat));
  const candles = evs.find(isCandles);
  const havdalah = evs.find(e => e.getDesc() === 'Havdalah') as TimedEvent | undefined;
  const z = new Zmanim(makeLocation(cfg), sat, useElev(cfg));
  return {
    candleLighting: fixCandleTime(candles, cfg),
    havdalah: havdalah?.eventTime ?? null,
    havdalahExact: cfg.havdalahMins != null ? new Date(z.sunset().getTime() + cfg.havdalahMins * 60000) : z.tzeit(cfg.havdalahDeg ?? 8.5),
    havdalahRabbeinuTam: z.sunsetOffset(72, false),
  };
}

/**
 * Pre-sunset candle lighting on the civil day `erev` (Friday or Erev Yom Tov), with the same
 * manual-minutes recompute as shabbatTimes. Falls back to sunset - (cfg minutes, or 18 abroad /
 * 20 in Israel as hebcal does) if hebcal emits no lighting for that day.
 */
export function candleLightingOn(erev: HDate, cfg: BoardConfig): Date {
  const evs = HebrewCalendar.calendar(candleOpts(cfg, erev, erev));
  const candles = evs.find(e => isCandles(e) && e.getDate().isSameDate(erev)) as TimedEvent | undefined;
  const t = fixCandleTime(candles, cfg);
  const z = new Zmanim(makeLocation(cfg), erev, useElev(cfg));
  if (t && t.getTime() < z.sunset().getTime()) return t;
  return z.sunsetOffset(-Math.abs(cfg.candleLightingMins ?? (cfg.il ? 20 : 18)), true);
}

const TITLES = {
  he: {chanukah: 'שבת חנוכה', rc: 'שבת ראש חודש', machar: 'מחר חודש', cholHamoed: 'שבת חול המועד'},
  en: {chanukah: 'Shabbat Chanukah', rc: 'Shabbat Rosh Chodesh', machar: 'Shabbat Machar Chodesh', cholHamoed: 'Shabbat Chol HaMoed'},
} as const;

/** "שבת חנוכה", "שבת ראש חודש", "שבת מחר חודש", "שבת חול המועד" + special Shabbatot. */
export function shabbatTitles(sat: HDate, cfg: BoardConfig): string[] {
  const lang = langOf(cfg);
  const T = TITLES[lang];
  const titles: string[] = [];
  const evs = getHolidaysOnDate(sat, cfg.il) ?? [];
  for (const e of evs) if (e.getFlags() & flags.SPECIAL_SHABBAT) titles.push(e.render(hebcalLocale(lang)));
  if (chanukahDay(sat)) titles.push(T.chanukah);
  if (evs.some(e => e.getFlags() & flags.ROSH_CHODESH)) titles.push(T.rc);
  else if ((getHolidaysOnDate(sat.next(), cfg.il) ?? []).some(e => e.getFlags() & flags.ROSH_CHODESH)) titles.push(T.machar);
  if (evs.some(e => e.getFlags() & flags.CHOL_HAMOED)) titles.push(T.cholHamoed);
  return titles;
}
