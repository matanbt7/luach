import {HDate, HebrewCalendar, Locale, Molad, flags} from '@hebcal/core';
import type {BoardConfig, EngineLocale} from './types';
import {DAYS_EN, DAYS_HE, HE, langOf} from './text';

export interface MoladText {
  dow: number;
  hour: number;
  minutes: number;
  chalakim: number;
  short: string;
  traditional: string;
}

export interface MevarchimInfo {
  month: string;
  roshChodeshDays: HDate[];
  announcement: string;
  molad: MoladText;
}

/**
 * Data for Shabbat Mevarchim. Hebcal marks it (no Mevarchim before Tishrei).
 * Rosh Chodesh is 2 days when the previous month has 30 days (30th + 1st).
 * Molad: traditional calculation, in "Jerusalem time" as printed in all luachot.
 * Never convert it with DST. Hours here are civil (00-23 from midnight).
 */
export function mevarchim(sat: HDate, cfg: BoardConfig): MevarchimInfo | null {
  const lang = langOf(cfg);
  const ev = (HebrewCalendar.calendar({start: sat, end: sat, shabbatMevarchim: true, il: cfg.il, noHolidays: true}) ?? [])
    .find(e => e.getFlags() & flags.SHABBAT_MEVARCHIM);
  if (!ev) return null;
  // the month being blessed starts within the next 7 days
  let d = sat.next();
  while (d.getDate() !== 1) d = d.next();
  const first = d;
  const monthName = lang === 'en' ? first.getMonthName() : Locale.gettext(first.getMonthName(), HE);
  const prevLen = HDate.daysInMonth(first.prev().getMonth(), first.prev().getFullYear());
  const rcDays = prevLen === 30 ? [first.prev(), first] : [first];
  const days = lang === 'en' ? DAYS_EN : DAYS_HE;
  const dayNames = rcDays.map(x => days[x.getDay()] ?? '');
  const mol = new Molad(first.getFullYear(), first.getMonth());
  return {
    month: monthName,
    roshChodeshDays: rcDays,
    announcement: lang === 'en'
      ? `Rosh Chodesh ${monthName} will be on ${dayNames.join(' and ')}`
      : `ראש חודש ${monthName} יהיה ביום ${dayNames.join(' וביום ')}`,
    molad: moladText(mol, lang),
  };
}

export function moladText(mol: Molad, locale: EngineLocale = 'he'): MoladText {
  const dow = mol.getDow(), h = mol.getHour(), min = mol.getMinutes(), ch = mol.getChalakim();
  const hh = String(h).padStart(2, '0'), mm = String(min).padStart(2, '0');
  if (locale === 'en') {
    // Hebrew day begins at night: civil Monday 22:27 is the night of Tuesday.
    const night = h >= 18 ? ` (night of ${DAYS_EN[(dow + 1) % 7]})` : '';
    return {
      dow, hour: h, minutes: min, chalakim: ch,
      short: `${DAYS_EN[dow]} ${hh}:${mm} and ${ch} chalakim`,
      traditional: `The molad will be on ${DAYS_EN[dow]}${night}, ${hh}:${mm} and ${ch} chalakim (Jerusalem time)`,
    };
  }
  // Hebrew day begins at night: civil Monday 22:27 is "ליל שלישי".
  const night = h >= 18 || h < 6;
  const hebDay = h >= 18 ? DAYS_HE[(dow + 1) % 7] : DAYS_HE[dow];
  const partOfDay = h < 6 ? 'לפנות בוקר' : h < 12 ? 'בבוקר' : h < 18 ? 'אחר הצהריים' : 'בערב';
  const h12 = ((h + 11) % 12) + 1;
  return {
    dow, hour: h, minutes: min, chalakim: ch,
    short: `יום ${DAYS_HE[dow]} ${hh}:${mm} ו-${ch} חלקים`,
    traditional: `המולד יהיה ${night && h >= 18 ? `בליל ${hebDay}` : `ביום ${DAYS_HE[dow]}`}, בשעה ${h12} ו-${min} דקות ${partOfDay} ו-${ch} חלקים`,
  };
}
