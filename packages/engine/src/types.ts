// Configuration and shared types for @luach/engine.
// Ported from the JSDoc typedef in lab/shul-engine.mjs (the verified reference engine).

/** Keys of the 15 zmanim the board shows (order = ZMANIM_DEFS). */
export type ZmanKey =
  | 'alot' | 'misheyakir' | 'sunrise' | 'shmaMGA' | 'shmaGRA' | 'tfilaMGA' | 'tfilaGRA'
  | 'chatzot' | 'minchaGedola' | 'minchaKetana' | 'plag' | 'sunset' | 'tzeit' | 'tzeitRT' | 'chatzotNight';

export type Nusach = 'ashkenaz' | 'sefard' | 'edot' | 'chabad' | 'teiman';
export type ZmanimProfileName = 'gra' | 'orHachaim' | 'chazonShamayim' | 'baalHatanya';
/** Display language. 'he' (default) is byte-identical to the lab engine. */
export type EngineLocale = 'he' | 'en';

export interface BoardConfig {
  latitude: number;
  longitude: number;
  /** meters; used only if useElevation. Negative values are clamped to 0 (see safeElevation). */
  elevation?: number;
  /** IANA time zone of the shul, e.g. 'Asia/Jerusalem'. Never the device's zone. */
  tzid: string;
  /** Israel schedule (1 day Yom Tov, Israeli parsha). Set from the shul's location, never a default. */
  il: boolean;
  cityName?: string;
  nusach?: Nusach;
  /** default 18 abroad, 20 IL, 40 Jerusalem, 30 Haifa: the gabbai chooses. */
  candleLightingMins?: number;
  /** e.g. 42/50/72; omit for tzeit 8.5 degrees */
  havdalahMins?: number;
  /** default 8.5 */
  havdalahDeg?: number;
  /** Jerusalem: Purim on 15 Adar (Shushan Purim) */
  walledCity?: boolean;
  /** when the board flips to the next Hebrew date */
  hebrewDaySwitch?: 'sunset' | 'tzeit';
  useElevation?: boolean;
  zmanimProfile?: ZmanimProfileName;
  /** final word of the Omer count. Default: בעומר for nusach ashkenaz, else לעומר. */
  omerWord?: 'לעומר' | 'בעומר' | string;
  /** minutes added per zman to align with the rav's luach */
  zmanimOffsets?: Partial<Record<ZmanKey, number>>;
  /** false hides modern Israeli days (Yom HaAtzmaut...) */
  showModern?: boolean;
  /** display language; default 'he' */
  locale?: EngineLocale;
  /** Kiddush Levana from 3 days (default) or 7 days after the molad (used by dayContext). */
  kiddushLevanaDays?: 3 | 7;
  /**
   * Days where only SOME congregations skip Tachanun (Isru Chag, Pesach Sheni, 1-12 Sivan,
   * Yom HaAtzmaut...): 'skip' shows "אין אומרים תחנון", 'say' (or unset) shows nothing.
   */
  tachanunMinhagDays?: 'say' | 'skip';
}

/** A civil (Gregorian) calendar date in the shul's time zone. m is 1-based. */
export interface Civil {
  y: number;
  m: number;
  d: number;
}
