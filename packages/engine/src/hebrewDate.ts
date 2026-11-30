import type {HDate} from '@hebcal/core';
import type {BoardConfig, Civil, EngineLocale} from './types';
import {civilDateIn, hdOfCivil} from './time';
import {zmanimOn} from './location';

export interface EffectiveHebrewDate {
  /** Hebrew date to show now (next day after the switch) */
  hd: HDate;
  /** Hebrew date of the civil day */
  civilHd: HDate;
  afterSwitch: boolean;
  civil: Civil;
}

/**
 * The Hebrew date to show right now. The Hebrew day starts at nightfall, so after
 * sunset (or tzeit, by config) the board shows tomorrow's Hebrew date.
 * Everything "Hebrew" (Omer, Chanukah candle count, Yom Tov, yahrzeit) must use this,
 * not the civil date: a common bug in shul boards.
 */
export function effectiveHebrewDate(now: Date, cfg: BoardConfig): EffectiveHebrewDate {
  const civil = civilDateIn(now, cfg.tzid);
  const hd = hdOfCivil(civil);
  const z = zmanimOn(cfg, hd);
  const switchAt = cfg.hebrewDaySwitch === 'tzeit' ? z.tzeit(8.5) : z.sunset();
  const after = now.getTime() >= switchAt.getTime();
  return {hd: after ? hd.next() : hd, civilHd: hd, afterSwitch: after, civil};
}

/** "ה' כסלו תשפ"ז". Hebrew numerals use geresh/gershayim (׳ ״), 15 = ט״ו, 16 = ט״ז. 'en': "5 Kislev 5787". */
export function hebDateText(hd: HDate, {nikud = false, year = true, locale = 'he'}: {nikud?: boolean; year?: boolean; locale?: EngineLocale} = {}): string {
  if (locale === 'en') return hd.render('en', year);
  return hd.renderGematriya(!nikud, !year);
}
