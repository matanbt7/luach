import {HDate, OmerEvent, gematriya, months} from '@hebcal/core';
import type {EngineLocale} from './types';
import {stripNikud} from './text';

export interface OmerInfo {
  day: number;
  weeks: number;
  days: number;
  text: string;
  sefira: string;
  short: string;
}

/**
 * Omer count for a Hebrew date (16 Nisan..5 Sivan). At night show the NEXT day's count
 * (pass the effective Hebrew date).
 * Final word: Shulchan Aruch 489:1 writes "בעומר"; Mishna Berura 489:8: "ברוב פוסקים הנוסח לעומר",
 * only lechatchila, either is valid. Siddurim differ even within one nusach, so it is a shul
 * setting (cfg.omerWord), not derived from nusach. 'ashkenaz' kept as a legacy alias for בעומר;
 * any other value means לעומר.
 */
export function omerFor(hd: HDate, omerWord: string = 'לעומר', locale: EngineLocale = 'he'): OmerInfo | null {
  if (omerWord === 'ashkenaz') omerWord = 'בעומר';
  if (omerWord !== 'בעומר') omerWord = 'לעומר';
  const start = new HDate(15, months.NISAN, hd.getFullYear());
  const n = hd.deltaDays(start);
  if (n < 1 || n > 49) return null;
  const ev = new OmerEvent(hd, n);
  if (locale === 'en') {
    return {day: n, weeks: Math.floor(n / 7), days: n % 7, text: ev.getTodayIs('en'), sefira: ev.sefira('en'), short: `${n} of the Omer`};
  }
  let text = stripNikud(ev.getTodayIs('he'));
  if (omerWord === 'בעומר') text = text.replace(/לעומר$/, 'בעומר');
  return {day: n, weeks: Math.floor(n / 7), days: n % 7, text, sefira: stripNikud(ev.sefira('he')), short: `${gematriya(n)} ${omerWord}`};
}
