// Demo configuration for the board (kept in the browser's localStorage).
// The real product stores the same choices in the device's settings document (packages/contract).
import type {BoardConfig, Nusach, PrayerDef, ZmanimProfileName} from '@luach/engine';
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
  /** fixed: one frozen screen for the whole Shabbat/Yom Tov (default). rotate: slow rotation (rav's approval). */
  shabbatPolicy: 'fixed' | 'rotate';
  /** Running clock on Shabbat: only if the rav allowed it. */
  showClockOnShabbat: boolean;
  /** Seconds per screen on weekdays. */
  rotateSec: number;
  messages: string[];
  tachanunMinhagDays: 'say' | 'skip';
  prayers: PrayerDef[];
}

/** Sample prayer schedule. The gabbai replaces it with the shul's real times. */
export const SAMPLE_PRAYERS: PrayerDef[] = [
  {name: 'שחרית', dayTypes: ['weekday'], time: {type: 'fixed', at: '06:30'}},
  {name: 'שחרית', dayTypes: ['roshChodesh', 'chanukah', 'fast', 'cholHamoed'], time: {type: 'fixed', at: '06:15'}},
  {name: 'מנחה', dayTypes: ['weekday'], time: {type: 'relative', zman: 'sunset', offsetMin: -20, round: 5, roundDir: 'down', weekFixed: true}},
  {name: 'מנחה וקבלת שבת', dayTypes: ['erevShabbat'], time: {type: 'relative', zman: 'sunset', offsetMin: -10, round: 5, roundDir: 'down'}},
  {name: 'ערבית', dayTypes: ['weekday'], time: {type: 'relative', zman: 'tzeit', offsetMin: 0, round: 5, roundDir: 'up', weekFixed: true}},
  {name: 'ערבית ב׳', dayTypes: ['weekday'], time: {type: 'fixed', at: '20:00'}},
  {name: 'שחרית', dayTypes: ['shabbat', 'chag'], time: {type: 'fixed', at: '08:00'}},
  {name: 'מנחה', dayTypes: ['shabbat', 'chag'], time: {type: 'relative', zman: 'sunset', offsetMin: -40, round: 5, roundDir: 'down'}},
  {name: 'ערבית', dayTypes: ['shabbat'], time: {type: 'relative', zman: 'tzeit', offsetMin: 0, round: 5, roundDir: 'up'}},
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
    tachanunMinhagDays: 'say',
    prayers: SAMPLE_PRAYERS,
  };
}

const KEY = 'luach.demo.config.v1';
export function loadConfig(): DemoConfig {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return {...defaultConfig(), ...(JSON.parse(raw) as Partial<DemoConfig>)};
  } catch { /* private mode / bad JSON: defaults */ }
  return defaultConfig();
}
export function saveConfig(c: DemoConfig): void {
  try { localStorage.setItem(KEY, JSON.stringify(c)); } catch { /* ignore */ }
}

export function cityOf(c: DemoConfig): City {
  return CITIES.find(x => x.en === c.cityEn) ?? CITIES.find(x => x.en === 'Jerusalem')!;
}

/** Suggested candle-lighting minutes for a city (Jerusalem 40, Haifa 30, most cities 18-20). */
export function suggestedCandleMins(city: City): number {
  return city.candleMinsMako ?? city.hebcalDefaultCandleMins ?? 20;
}

export function toBoardConfig(c: DemoConfig): BoardConfig {
  const city = cityOf(c);
  const cfg: BoardConfig = {
    latitude: city.latitude, longitude: city.longitude, elevation: city.elevation ?? 0, useElevation: true,
    tzid: city.tzid, il: true, cityName: city.en, nusach: c.nusach, zmanimProfile: c.zmanimProfile,
    candleLightingMins: c.candleMins, walledCity: city.en === 'Jerusalem',
    tachanunMinhagDays: c.tachanunMinhagDays,
  };
  // Or HaChaim luach: motzaei Shabbat = sunset + 30 minutes (lab/zmanim-profiles.mjs).
  if (c.zmanimProfile === 'orHachaim') cfg.havdalahMins = 30;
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
