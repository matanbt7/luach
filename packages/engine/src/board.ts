import {HebrewCalendar, flags, gematriya, getHolidaysOnDate} from '@hebcal/core';
import type {HDate} from '@hebcal/core';
import type {BoardConfig, Civil} from './types';
import {effectiveHebrewDate, hebDateText} from './hebrewDate';
import {chanukahCandlesTonight, chanukahDay} from './chanukah';
import {zmanimFor} from './zmanim';
import type {ZmanEntry} from './zmanim';
import {shabbatReading, shabbatTimes, shabbatTitles, upcomingShabbat} from './shabbat';
import type {ShabbatReading, ShabbatTimes} from './shabbat';
import {mevarchim} from './mevarchim';
import type {MevarchimInfo} from './mevarchim';
import {omerFor} from './omer';
import type {OmerInfo} from './omer';
import {tefillah} from './tefillah';
import type {TefillahInfo} from './tefillah';
import {learning} from './learning';
import type {LearningInfo} from './learning';
import {dayName, hebcalLocale, langOf} from './text';

export interface BoardData {
  now: Date;
  civil: Civil;
  weekday: string;
  hebrewDate: string;
  afterSunset: boolean;
  holidaysToday: string[];
  chanukahCandlesTonight: number | null;
  upcoming: {date: HDate; dateText: string; name: string}[];
  zmanim: ZmanEntry[];
  shabbat: {date: HDate; dateText: string; titles: string[]} & ShabbatReading & ShabbatTimes & {mevarchim: MevarchimInfo | null};
  omer: OmerInfo | null;
  tefillah: TefillahInfo;
  learning: LearningInfo;
}

/** Everything for the screen at instant `now` (always passed in; the engine never reads the clock). */
export function boardData(now: Date, cfg: BoardConfig): BoardData {
  const lang = langOf(cfg);
  const loc = hebcalLocale(lang);
  const {hd, civilHd, afterSwitch, civil} = effectiveHebrewDate(now, cfg);
  const sat = upcomingShabbat(civilHd);
  const today = (getHolidaysOnDate(hd, cfg.il) ?? [])
    .filter(e => !(e.getFlags() & flags.MODERN_HOLIDAY) || cfg.showModern !== false)
    .filter(e => !(e.getFlags() & flags.CHANUKAH_CANDLES)); // candle labels belong to the civil evening
  const upcoming = HebrewCalendar.calendar({start: hd.next(), end: hd.add(14), il: cfg.il, noModern: cfg.showModern === false})
    .map(e => ({date: e.getDate(), dateText: hebDateText(e.getDate(), {year: false, locale: lang}), name: e.render(loc)}));
  const chDay = chanukahDay(hd);
  const chanukahLabel = chDay ? [lang === 'en' ? `Chanukah day ${chDay}` : `חנוכה יום ${gematriya(chDay)}`] : [];
  return {
    now,
    civil,
    weekday: dayName(civilHd.getDay(), lang),
    hebrewDate: hebDateText(hd, {locale: lang}),
    afterSunset: afterSwitch,
    holidaysToday: today.map(e => e.render(loc)).concat(chanukahLabel),
    chanukahCandlesTonight: chanukahCandlesTonight(civilHd),
    upcoming,
    zmanim: zmanimFor(civil, cfg, {offsets: cfg.zmanimOffsets}),
    shabbat: {
      date: sat, dateText: hebDateText(sat, {year: false, locale: lang}), titles: shabbatTitles(sat, cfg),
      ...shabbatReading(sat, cfg), ...shabbatTimes(sat, cfg), mevarchim: mevarchim(sat, cfg),
    },
    omer: omerFor(hd, cfg.omerWord ?? (cfg.nusach === 'ashkenaz' ? 'בעומר' : 'לעומר'), lang),
    tefillah: tefillah(hd, cfg),
    learning: learning(civilHd, cfg.il, lang), // daily learning follows the civil day
  };
}
