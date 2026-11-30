// Day context: boolean flags for screen show-conditions ("only during the Omer", "only on
// Chanukah", "only in a Shabbat Mevarchim week"...). Pure: the instant is passed in.
//
// Evening-awareness: flags that follow the Hebrew day (roshChodesh, cholHamoed, chanukah,
// omer, beinHametzarim, tishaBav) use the EFFECTIVE Hebrew date (after sunset / tzeit per
// cfg.hebrewDaySwitch = the next day). Flags about the civil day (erevShabbat, erevChag,
// fastEve, mevarchimWeek) use the civil date in cfg.tzid.
import {HDate, flags, getHolidaysOnDate, months} from '@hebcal/core';
import type {HolidayEvent} from '@hebcal/core';
import type {BoardConfig, Civil} from './types';
import {effectiveHebrewDate, hebDateText} from './hebrewDate';
import {chanukahCandlesTonight, chanukahDay} from './chanukah';
import {omerFor} from './omer';
import {mevarchim} from './mevarchim';
import {kiddushLevana} from './learning';
import {chagEventsOn, holyWindows, motzaei} from './holyWindows';
import type {HolyWindow, HolyWindowOptions} from './holyWindows';
import {zmanimOn} from './location';
import {hebcalLocale, langOf} from './text';

export interface DayContext {
  now: Date;
  il: boolean;
  civil: Civil;
  civilHd: HDate;
  /** effective Hebrew date (next day after the switch) */
  hebrewDate: HDate;
  hebrewDateText: string;
  afterSunset: boolean;
  /** civil Friday, before the Hebrew-day switch */
  erevShabbat: boolean;
  /** civil day before a CHAG day (and not itself CHAG), before the Hebrew-day switch */
  erevChag: boolean;
  /** inside [candle lighting, motzaei] of a Shabbat/Yom Tov run; 'yomtov' wins on Yom Tov that falls on Shabbat */
  holyKind: 'none' | 'shabbat' | 'yomtov';
  holyWindow: HolyWindow | null;
  roshChodesh: boolean;
  cholHamoed: boolean;
  chanukah: boolean;
  chanukahDay: number | null;
  /** candles lit on the evening of this civil day (1-8) or null */
  candlesTonight: number | null;
  omerActive: boolean;
  omerDay: number | null;
  /** Sunday..Shabbat of a week whose Shabbat is Shabbat Mevarchim (civil week) */
  mevarchimWeek: boolean;
  mevarchimMonth: string | null;
  /** a public fast is in effect today (civil day of a minor fast until its end; YK / Tish'a B'Av from sunset) */
  fast: boolean;
  fastName: string | null;
  /** the civil day before a public fast (for Yom Kippur / Tish'a B'Av only until sunset) */
  fastEve: boolean;
  /** night (sunset..sunrise) and between the 3-day (or 7-day by cfg) start and the Maharil end */
  kiddushLevanaOpen: boolean;
  /** 17 Tammuz .. Tish'a B'Av (9 Av, or 10 Av when postponed), by the effective Hebrew date */
  beinHametzarim: boolean;
  tishaBav: boolean;
}

/**
 * The public fast on a Hebrew date, or null. hebcal also flags Yom Kippur Katan, BeHaB,
 * Ta'anit Bechorot and Erev Tish'a B'Av with a fast flag; none of those is a public fast.
 */
export function publicFastOn(hd: HDate, il: boolean): HolidayEvent | null {
  return (getHolidaysOnDate(hd, il) ?? []).find(e => {
    const f = e.getFlags();
    return (f & (flags.MINOR_FAST | flags.MAJOR_FAST)) !== 0
      && !(f & (flags.EREV | flags.BEHAB | flags.YOM_KIPPUR_KATAN))
      && e.getDesc() !== "Ta'anit Bechorot";
  }) ?? null;
}

/** Day on which Tish'a B'Av is observed in Hebrew year y (10 Av when 9 Av is Shabbat). */
export function tishaBavDay(y: number): HDate {
  const nine = new HDate(9, months.AV, y);
  return nine.getDay() === 6 ? nine.next() : nine;
}

/** hebcal's default end of a minor fast: tzeit 7.083 degrees. */
const MINOR_FAST_END_DEG = 7.083;

export function dayContext(now: Date, cfg: BoardConfig, opts: {holy?: HolyWindowOptions} = {}): DayContext {
  const lang = langOf(cfg);
  const {hd, civilHd, afterSwitch, civil} = effectiveHebrewDate(now, cfg);
  const t = now.getTime();
  const z = zmanimOn(cfg, civilHd);
  const sunset = z.sunset().getTime();

  // ---- Shabbat / Yom Tov in effect
  const holy = holyWindows(civilHd.prev(), civilHd.next(), cfg, opts.holy ?? {});
  const win = holy.find(w => w.start.getTime() <= t && t < w.end.getTime()) ?? null;
  let holyKind: DayContext['holyKind'] = 'none';
  if (win) {
    const first = win.days[0]!, last = win.days[win.days.length - 1]!;
    const active = win.days.find(d => d.isSameDate(hd)) ?? (hd.deltaDays(first) < 0 ? first : last);
    holyKind = chagEventsOn(active, cfg.il).length ? 'yomtov' : 'shabbat';
  }

  const evs = getHolidaysOnDate(hd, cfg.il) ?? [];
  const has = (f: number): boolean => evs.some(e => e.getFlags() & f);

  // ---- fasts
  const todayFast = publicFastOn(civilHd, cfg.il);
  const tomorrowFast = publicFastOn(civilHd.next(), cfg.il);
  const isMajor = (e: HolidayEvent | null): boolean => !!e && (e.getFlags() & flags.MAJOR_FAST) !== 0;
  let fastEv: HolidayEvent | null = null;
  if (todayFast) {
    const end = isMajor(todayFast) ? motzaei(civilHd, cfg, {deg: cfg.havdalahDeg ?? 8.5}) : z.tzeit(MINOR_FAST_END_DEG);
    if (t < end.getTime()) fastEv = todayFast;
  }
  if (!fastEv && tomorrowFast && isMajor(tomorrowFast) && t >= sunset) fastEv = tomorrowFast;
  const fastEve = !!tomorrowFast && !(isMajor(tomorrowFast) && t >= sunset);

  // ---- Kiddush Levana (month of the effective Hebrew date: the window never starts before day 2)
  const kl = kiddushLevana(hd);
  const klFrom = (cfg.kiddushLevanaDays === 7 ? kl.from7 : kl.from3).getTime();
  const night = t >= sunset || t < z.sunrise().getTime();

  // ---- Bein HaMetzarim / Tish'a B'Av
  const y = hd.getFullYear();
  const tb = tishaBavDay(y);
  const tamuz17 = new HDate(17, months.TAMUZ, y);
  const beinHametzarim = hd.deltaDays(tamuz17) >= 0 && hd.deltaDays(tb) <= 0;

  const chDay = chanukahDay(hd);
  const omer = omerFor(hd);
  const mev = mevarchim(civilHd.getDay() === 6 ? civilHd : civilHd.onOrAfter(6), cfg);
  const civilIsChag = chagEventsOn(civilHd, cfg.il).length > 0;

  return {
    now, il: cfg.il, civil, civilHd, hebrewDate: hd, hebrewDateText: hebDateText(hd, {locale: lang}),
    afterSunset: afterSwitch,
    erevShabbat: civilHd.getDay() === 5 && !afterSwitch,
    erevChag: !civilIsChag && chagEventsOn(civilHd.next(), cfg.il).length > 0 && !afterSwitch,
    holyKind, holyWindow: win,
    roshChodesh: has(flags.ROSH_CHODESH),
    cholHamoed: has(flags.CHOL_HAMOED),
    chanukah: chDay != null, chanukahDay: chDay, candlesTonight: chanukahCandlesTonight(civilHd),
    omerActive: omer != null, omerDay: omer?.day ?? null,
    mevarchimWeek: mev != null, mevarchimMonth: mev?.month ?? null,
    fast: fastEv != null, fastName: fastEv ? fastEv.render(hebcalLocale(lang)) : null, fastEve,
    kiddushLevanaOpen: night && klFrom <= t && t < kl.untilMaharil.getTime(),
    beinHametzarim, tishaBav: hd.isSameDate(tb),
  };
}
