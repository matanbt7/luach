// Text helpers: hebcal locale names, weekday names, nikud stripping.
import type {BoardConfig, EngineLocale} from './types';

export const HE = 'he-x-NoNikud'; // Hebrew without nikud. Use 'he' for nikud.
export const DAYS_HE: readonly string[] = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
export const DAYS_EN: readonly string[] = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function langOf(cfg?: Pick<BoardConfig, 'locale'> | null): EngineLocale {
  return cfg?.locale === 'en' ? 'en' : 'he';
}
/** hebcal render locale for an engine locale. */
export function hebcalLocale(lang: EngineLocale): string {
  return lang === 'en' ? 'en' : HE;
}
export function dayName(dow: number, lang: EngineLocale = 'he'): string {
  return (lang === 'en' ? DAYS_EN : DAYS_HE)[dow] ?? '';
}

/**
 * Strip cantillation + vowel points, but keep maqaf (U+05BE), paseq (U+05C0),
 * sof pasuq (U+05C3) and nun hafukha (U+05C6). Same character class as the lab engine.
 */
export function stripNikud<T>(s: T): T {
  return (typeof s === 'string' ? s.replace(/[֑-ׇֽֿׁׂׅׄ]/g, '') : s) as T;
}
