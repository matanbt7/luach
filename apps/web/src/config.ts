// Demo configuration for the board (kept in the browser's localStorage).
// The real product stores the same choices in the device's settings document (packages/contract).
import type {BoardConfig, Nusach, PrayerDef, ZmanKey, ZmanimProfileName} from '@luach/engine';
import citiesRaw from '../../../data/cities-il.json';
import type {ThemeId} from './themes';

export interface City {
  he: string; en: string; latitude: number; longitude: number; elevation: number | null;
  tzid: string; candleMinsMako?: number; hebcalDefaultCandleMins?: number;
}
export const CITIES: City[] = (citiesRaw as City[]).slice().sort((a, b) => a.he.localeCompare(b.he, 'he'));

export interface DemoConfig {
  shulName: string;
  cityEn: string;
  nusach: Nusach;
  zmanimProfile: ZmanimProfileName;
  candleMins: number;
  theme: ThemeId;
  /** fixed: one frozen screen for the whole Shabbat/Yom Tov (default). rotate: slow rotation (rav's approval).
   *  off: the screen stays dark for the whole window. */
  shabbatPolicy: 'fixed' | 'rotate' | 'off';
  /** Running clock on Shabbat: only if the rav allowed it. */
  showClockOnShabbat: boolean;
  /** Seconds per screen on weekdays. */
  rotateSec: number;
  messages: string[];
  /** main page: 'classic' = the common one-page board (prayers at the sides, clock + zmanim, message board) */
  layout: 'classic' | 'modern';
  /** only the main page, no rotation (like a fixed printed board) */
  singlePage: boolean;
  /** a fixed conduct line, e.g. "נא לא לדבר בשעת התפילה וקריאת התורה" ('' = none) */
  conduct: string;
  mazaltov: string[];
  shiurim: string[];
  tachanunMinhagDays: 'say' | 'skip';
  prayers: PrayerDef[];
  // ---- set only when the board runs on the device (from the settings document)
  /** exact location (a city from the list, or the shul's own coordinates) */
  location?: {lat: number; lon: number; elevation: number; useElevation: boolean; tzid: string; il: boolean; walledCity: boolean; nameHe: string};
  omerWord?: 'לעומר' | 'בעומר';
  /** end of Shabbat: minutes after sunset, or degrees below the horizon (default 8.5 degrees) */
  havdalah?: {mins: number} | {deg: number};
  enterLeadMin?: number;
  exitLagMin?: number;
  zmanimOffsets?: Partial<Record<ZmanKey, number>>;
  kiddushLevanaDays?: 3 | 7;
  showModern?: boolean;
  /** yahrzeits falling in the coming days (computed from the content document) */
  memorial?: {name: string; dateText: string; today: boolean}[];
}

/** Sample prayer schedule. The gabbai replaces it with the shul's real times. */
export const SAMPLE_PRAYERS: PrayerDef[] = [
  {name: 'שחרית', dayTypes: ['weekday'], time: {type: 'fixed', at: '06:30'}},
  {name: 'שחרית', dayTypes: ['roshChodesh', 'chanukah', 'fast', 'cholHamoed'], time: {type: 'fixed', at: '06:15'}},
  {name: 'מנחה', dayTypes: ['weekday'], time: {type: 'relative', zman: 'sunset', offsetMin: -20, round: 5, roundDir: 'down', weekFixed: true}},
  {name: 'מנחה וקבלת שבת', dayTypes: ['erevShabbat'], time: {type: 'relative', zman: 'sunset', offsetMin: -10, round: 5, roundDir: 'down'}},
  {name: 'ערבית', dayTypes: ['weekday'], time: {type: 'relative', zman: 'tzeit', offsetMin: 0, round: 5, roundDir: 'up', weekFixed: true}},
  {name: 'ערבית ב׳', dayTypes: ['weekday'], time: {type: 'fixed', at: '21:00'}},
  {name: 'שחרית', dayTypes: ['shabbat', 'chag'], time: {type: 'fixed', at: '08:00'}},
  {name: 'מנחה', dayTypes: ['shabbat', 'chag'], time: {type: 'relative', zman: 'sunset', offsetMin: -40, round: 5, roundDir: 'down'}},
  // (no Motzaei-Shabbat Ma'ariv: "nightfall" is not the end of Shabbat in every method; the board shows "צאת השבת")
];
// Friday has no regular weekday mincha/maariv: the erevShabbat entry above replaces them by day type.
// (resolvePrayerTimes picks per NAME, so "מנחה"/"ערבית" on Friday are removed in model.ts.)

export function defaultConfig(): DemoConfig {
  return {
    shulName: 'בית הכנסת',
    cityEn: 'Kfar Saba',
    nusach: 'ashkenaz',
    zmanimProfile: 'gra',
    candleMins: 18,
    theme: 'heichal',
    shabbatPolicy: 'fixed',
    showClockOnShabbat: false,
    rotateSec: 15,
    messages: [],
    layout: 'classic',
    singlePage: false,
    conduct: 'נא לא לדבר בשעת התפילה וקריאת התורה',
    mazaltov: [],
    shiurim: [],
    tachanunMinhagDays: 'say',
    prayers: SAMPLE_PRAYERS,
  };
}

const KEY = 'luach.demo.config.v1';
export function loadConfig(): DemoConfig {
  try {
    const raw = localStorage.getItem(KEY);
    // prayers are not editable in the demo yet: always the current sample, never a stale saved copy
    if (raw) return {...defaultConfig(), ...(JSON.parse(raw) as Partial<DemoConfig>), prayers: SAMPLE_PRAYERS};
  } catch { /* private mode / bad JSON: defaults */ }
  return defaultConfig();
}
export function saveConfig(c: DemoConfig): void {
  try { localStorage.setItem(KEY, JSON.stringify(c)); } catch { /* ignore */ }
}

/** Stable id for a city in the list ("kfar-saba"), stored in settings.location.cityId. */
export const cityId = (c: City): string => c.en.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function cityOf(c: DemoConfig): City {
  if (c.location) {
    return {he: c.location.nameHe, en: c.cityEn, latitude: c.location.lat, longitude: c.location.lon,
      elevation: c.location.elevation, tzid: c.location.tzid};
  }
  return CITIES.find(x => x.en === c.cityEn) ?? CITIES.find(x => x.en === 'Jerusalem')!;
}

/** Suggested candle-lighting minutes for a city (Jerusalem 40, Haifa 30, most cities 18-20). */
export function suggestedCandleMins(city: City): number {
  return city.candleMinsMako ?? city.hebcalDefaultCandleMins ?? 20;
}

export function toBoardConfig(c: DemoConfig): BoardConfig {
  const city = cityOf(c);
  const L = c.location;
  const cfg: BoardConfig = {
    latitude: city.latitude, longitude: city.longitude, elevation: city.elevation ?? 0, useElevation: L ? L.useElevation : true,
    tzid: city.tzid, il: L ? L.il : true, cityName: city.en, nusach: c.nusach, zmanimProfile: c.zmanimProfile,
    candleLightingMins: c.candleMins, walledCity: L ? L.walledCity : city.en === 'Jerusalem',
    tachanunMinhagDays: c.tachanunMinhagDays,
  };
  if (c.omerWord) cfg.omerWord = c.omerWord;
  if (c.zmanimOffsets) cfg.zmanimOffsets = c.zmanimOffsets;
  if (c.kiddushLevanaDays) cfg.kiddushLevanaDays = c.kiddushLevanaDays;
  if (c.showModern !== undefined) cfg.showModern = c.showModern;
  if (c.havdalah) {
    if ('mins' in c.havdalah) cfg.havdalahMins = c.havdalah.mins;
    else cfg.havdalahDeg = c.havdalah.deg;
  } else if (c.zmanimProfile === 'orHachaim') {
    // Or HaChaim luach: motzaei Shabbat = sunset + 30 minutes (lab/zmanim-profiles.mjs).
    cfg.havdalahMins = 30;
  }
  return cfg;
}

export const NUSACH_LABEL: Record<Nusach, string> = {
  ashkenaz: 'אשכנז', sefard: 'ספרד (חסידים)', edot: 'עדות המזרח', chabad: 'חב״ד', teiman: 'תימן',
};
export const PROFILE_LABEL: Record<ZmanimProfileName, string> = {
  gra: 'גר״א (לוח אשכנזי רגיל)', orHachaim: 'אור החיים (ספרדי)', chazonShamayim: 'חזון שמים', baalHatanya: 'בעל התניא (חב״ד)',
};
/** Footnote on the zmanim screen: which method the times follow. */
export const PROFILE_SHORT: Record<ZmanimProfileName, string> = {
  gra: 'שיטת הגר״א', orHachaim: 'לוח אור החיים', chazonShamayim: 'שיטת חזון שמים', baalHatanya: 'שיטת בעל התניא',
};
