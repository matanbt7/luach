import type {Zmanim} from '@hebcal/core';
import type {BoardConfig, Civil, ZmanKey} from './types';
import {fmtTime, fmtTimeRounded, hdOfCivil} from './time';
import {zmanimOn} from './location';
import {PROFILES} from './zmanimProfiles';
import {langOf} from './text';

export type ZmanDef = readonly [key: ZmanKey, he: string, fn: (z: Zmanim) => Date];

export const ZMANIM_DEFS: readonly ZmanDef[] = [
  ['alot', 'עלות השחר', z => z.alotHaShachar()],                 // 16.1 degrees
  ['misheyakir', 'זמן טלית ותפילין', z => z.misheyakir()],     // 11.5 degrees
  ['sunrise', 'הנץ החמה', z => z.sunrise()],
  ['shmaMGA', 'סוף זמן ק"ש מג"א', z => z.sofZmanShmaMGA()],
  ['shmaGRA', 'סוף זמן ק"ש גר"א', z => z.sofZmanShma()],
  ['tfilaMGA', 'סוף זמן תפילה מג"א', z => z.sofZmanTfillaMGA()],
  ['tfilaGRA', 'סוף זמן תפילה גר"א', z => z.sofZmanTfilla()],
  ['chatzot', 'חצות היום', z => z.chatzot()],
  ['minchaGedola', 'מנחה גדולה', z => z.minchaGedola()],
  ['minchaKetana', 'מנחה קטנה', z => z.minchaKetana()],
  ['plag', 'פלג המנחה', z => z.plagHaMincha()],
  ['sunset', 'שקיעה', z => z.sunset()],
  ['tzeit', 'צאת הכוכבים', z => z.tzeit(8.5)],
  ['tzeitRT', 'צאת הכוכבים ר"ת', z => z.sunsetOffset(72, false)],
  ['chatzotNight', 'חצות הלילה', z => z.chatzotNight()],
];

export const ZMAN_KEYS: readonly ZmanKey[] = ZMANIM_DEFS.map(([k]) => k);

export const ZMANIM_LABELS_EN: Record<ZmanKey, string> = {
  alot: 'Dawn (Alot HaShachar)', misheyakir: 'Earliest Tallit & Tefillin', sunrise: 'Sunrise',
  shmaMGA: 'Latest Shema (MGA)', shmaGRA: 'Latest Shema (GRA)', tfilaMGA: 'Latest Shacharit (MGA)',
  tfilaGRA: 'Latest Shacharit (GRA)', chatzot: 'Midday (Chatzot)', minchaGedola: 'Earliest Mincha',
  minchaKetana: 'Mincha Ketana', plag: 'Plag HaMincha', sunset: 'Sunset', tzeit: 'Nightfall',
  tzeitRT: 'Nightfall (Rabbeinu Tam)', chatzotNight: 'Midnight',
};

export interface ZmanEntry {
  key: ZmanKey;
  he: string;
  time: Date;
  text: string;
  /** only with cfg.locale !== 'he' (Hebrew output stays identical to the lab engine) */
  label?: string;
}

/**
 * Zmanim for a civil date. `offsets` lets the gabbai align with the local luach (minutes).
 * cfg.zmanimProfile: 'gra' (default) | 'orHachaim' | 'chazonShamayim' | 'baalHatanya'
 * (see zmanimProfiles.ts; orHachaim verified vs karvenu.co.il within 0.5 min).
 */
export function zmanimFor(civil: Civil, cfg: BoardConfig,
  {keys, offsets = {}}: {keys?: readonly ZmanKey[]; offsets?: Partial<Record<ZmanKey, number>> | undefined} = {}): ZmanEntry[] {
  const z = zmanimOn(cfg, hdOfCivil(civil));
  const prof = cfg.zmanimProfile && cfg.zmanimProfile !== 'gra' ? PROFILES[cfg.zmanimProfile].compute(z) : null;
  const lang = langOf(cfg);
  const offs = offsets ?? {};
  return ZMANIM_DEFS.filter(([k]) => !keys || keys.includes(k)).map(([key, he, fn]) => {
    const p = prof && key !== 'chatzotNight' ? prof[key] : undefined;
    // chatzot of the COMING night = midpoint of today's sunset and tomorrow's sunrise.
    // (hebcal's chatzotNight() is sunrise minus 6 night-hours, i.e. the night BEFORE this day.)
    let t = key === 'chatzotNight'
      ? new Date((z.sunset().getTime() + zmanimOn(cfg, hdOfCivil(civil).next()).sunrise().getTime()) / 2)
      : (p ? p : fn(z));
    const off = offs[key];
    if (off) t = new Date(t.getTime() + off * 60000);
    const e: ZmanEntry = {key, he, time: t, text: fmtTime(t, cfg.tzid)};
    if (lang !== 'he') e.label = ZMANIM_LABELS_EN[key];
    return e;
  });
}

/** One zman as a Date (profile + offsets applied), or null. */
export function zmanOn(civil: Civil, cfg: BoardConfig, key: ZmanKey): Date | null {
  return zmanimFor(civil, cfg, {keys: [key], offsets: cfg.zmanimOffsets})[0]?.time ?? null;
}

/**
 * Display rounding, l'chumra: a zman FROM which something becomes allowed or required rounds UP
 * (dawn, tallit, sunrise, mincha, nightfall); a DEADLINE rounds DOWN (Shema, tefillah, chatzot,
 * sunset). Plag: shown rounded up because the board uses it as a start (early Shabbat, Chanukah,
 * Ma'ariv); communities that treat it as the end of Mincha should pray before it anyway.
 * (Listed for rav review in docs/halacha/he/RAV-APPROVAL.md.)
 */
export const ZMAN_ROUNDING: Record<ZmanKey, 'up' | 'down'> = {
  alot: 'up', misheyakir: 'up', sunrise: 'up', shmaMGA: 'down', shmaGRA: 'down', tfilaMGA: 'down', tfilaGRA: 'down',
  chatzot: 'down', minchaGedola: 'up', minchaKetana: 'up', plag: 'up', sunset: 'down', tzeit: 'up', tzeitRT: 'up',
  chatzotNight: 'down',
};

/** Display text of a zman with its l'chumra rounding (ZMAN_ROUNDING). */
export function zmanText(key: ZmanKey, time: Date, tzid: string): string {
  return fmtTimeRounded(time, tzid, ZMAN_ROUNDING[key]);
}
