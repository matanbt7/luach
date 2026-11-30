import './polyfills'; // must stay first: shims structuredClone before @hebcal/learning loads (Chromium < 98)
import {DailyLearning, HDate, HebrewCalendar, Molad} from '@hebcal/core';
import '@hebcal/learning'; // registers the daily-learning calendars with @hebcal/core
import type {EngineLocale} from './types';
import {hebcalLocale} from './text';

export interface LearningInfo {
  dafYomi?: string;
  mishnaYomi?: string;
  rambam?: string;
  nachYomi?: string;
  yerushalmi?: string;
  tehillim?: string;
  pirkeiAvot?: string;
  chofetzChaim?: string;
}

const CALENDARS: ReadonlyArray<readonly [keyof LearningInfo, string]> = [
  ['dafYomi', 'dafyomi'], ['mishnaYomi', 'mishnayomi'], ['rambam', 'rambam1'],
  ['nachYomi', 'nachyomi'], ['yerushalmi', 'yerushalmi-vilna'], ['tehillim', 'psalms'],
  ['pirkeiAvot', 'pirkeiavotsummer'], ['chofetzChaim', 'chofetzchaim'],
];

/** Daily learning. Follows the CIVIL day (pass the civil day's HDate, not the effective one). */
export function learning(hd: HDate, il: boolean, locale: EngineLocale = 'he'): LearningInfo {
  const out: LearningInfo = {};
  for (const [key, cal] of CALENDARS) {
    const ev = DailyLearning.lookup(cal, hd, il);
    if (ev) out[key] = ev.render(hebcalLocale(locale));
  }
  return out;
}

/**
 * Yahrzeit for this Hebrew year. Pass the Hebrew date of death (or a civil date AND
 * whether death was after sunset). Uses hebcal's Ashkenazi rules for Adar / 30 Cheshvan /
 * 30 Kislev. Customs differ (Sefardim: Adar II, some: both Adars): show and let the family decide.
 */
export function yahrzeitThisYear(deathHd: HDate | Date, hyear: number): HDate | undefined {
  return HebrewCalendar.getYahrzeit(hyear, deathHd);
}

export interface KiddushLevanaTimes {
  from3: Date;
  from7: Date;
  untilMaharil: Date;
  until15: Date;
}

/** Kiddush Levana window for the Hebrew month of hd (real instants, from the molad). */
export function kiddushLevana(hd: HDate): KiddushLevanaTimes {
  const mol = new Molad(hd.getFullYear(), hd.getMonth());
  const toDate = (zdt: {epochMilliseconds: number}): Date => new Date(zdt.epochMilliseconds);
  return {
    from3: toDate(mol.getTchilasZmanKidushLevana3Days()),
    from7: toDate(mol.getTchilasZmanKidushLevana7Days()),
    untilMaharil: toDate(mol.getSofZmanKidushLevanaBetweenMoldos()),
    until15: toDate(mol.getSofZmanKidushLevana15Days()),
  };
}
