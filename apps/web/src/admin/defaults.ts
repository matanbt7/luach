// Community presets and prayer templates for the setup wizard and the admin. Every value is a default
// the gabbai can change; the sources for the per-nusach choices are in knowledge/16 and knowledge/14.
import {NUSACHIM, defaultSettings, type PrayerDef, type SettingsDraft, type SettingsV1} from '@luach/contract';
import {CITIES, cityId, suggestedCandleMins, type City} from '../config';

export type Profile = (typeof NUSACHIM)[number];

export const PROFILE_LABEL: Record<Profile, string> = {
  ashkenaz: 'אשכנז', sefard: 'ספרד (נוסח ספרד)', edot: 'עדות המזרח', chassidic: 'חסידים', chabad: 'חב״ד', teiman: 'תימן',
};

/** Defaults that follow from the community's nusach (each can be changed later). */
export function communityPreset(profile: Profile): SettingsV1['community'] & {motzash: SettingsV1['shabbat']['motzash']} {
  return {
    profile,
    zmanimProfile: profile === 'edot' ? 'orHachaim' : profile === 'chabad' ? 'baalHatanya' : 'gra',
    // Ashkenaz (and the Mishna Berura's "most poskim"): 3 days; Shulchan Aruch / Kabbalah / most Chassidim: 7 (knowledge/16)
    kiddushLevanaDays: profile === 'ashkenaz' || profile === 'chabad' ? 3 : 7,
    omerWord: profile === 'ashkenaz' ? 'בעומר' : 'לעומר',
    showModern: true,
    tachanunNewDays: 'community',
    motzash: profile === 'edot' ? {method: 'orHachaim30'} : {method: 'deg', value: 8.5},
  };
}

export function locationOf(city: City): SettingsV1['location'] {
  return {
    source: 'city', cityId: cityId(city), lat: city.latitude, lon: city.longitude, elevation: city.elevation ?? 0,
    useElevation: true, tzid: city.tzid, il: true, walledCity: city.en === 'Jerusalem',
  };
}
export const cityById = (id: string | undefined): City | undefined => (id ? CITIES.find(c => cityId(c) === id) : undefined);
export const candleSuggestion = (loc: SettingsV1['location'] | undefined): number => {
  const c = cityById(loc?.cityId);
  return c ? suggestedCandleMins(c) : loc?.il === false ? 18 : 20;
};

let seq = 0;
export const newId = (prefix = 'p'): string => `${prefix}${Date.now().toString(36)}${(seq++).toString(36)}`;

/** A typical schedule to start from: the gabbai changes the times to the shul's real ones. */
export function prayerTemplate(t: {shacharit: string; minchaBeforeSunset: number; arvit: 'tzeit' | string; shabbatShacharit: string}): PrayerDef[] {
  const arvit: PrayerDef['time'] = t.arvit === 'tzeit'
    ? {type: 'relative', zman: 'tzeit', offsetMin: 0, round: 5, roundDir: 'up', weekFixed: true}
    : {type: 'fixed', at: t.arvit};
  return [
    {id: newId(), name: 'שחרית', dayTypes: ['weekday'], time: {type: 'fixed', at: t.shacharit}},
    {id: newId(), name: 'מנחה', dayTypes: ['weekday'], time: {type: 'relative', zman: 'sunset', offsetMin: -t.minchaBeforeSunset, round: 5, roundDir: 'down', weekFixed: true}},
    {id: newId(), name: 'ערבית', dayTypes: ['weekday'], time: arvit},
    {id: newId(), name: 'מנחה וקבלת שבת', dayTypes: ['erevShabbat'], time: {type: 'relative', zman: 'sunset', offsetMin: -10, round: 5, roundDir: 'down', weekFixed: false}},
    {id: newId(), name: 'שחרית', dayTypes: ['shabbat', 'chag'], time: {type: 'fixed', at: t.shabbatShacharit}},
    {id: newId(), name: 'מנחה', dayTypes: ['shabbat', 'chag'], time: {type: 'relative', zman: 'sunset', offsetMin: -40, round: 5, roundDir: 'down', weekFixed: false}},
    // No Motzaei-Shabbat Ma'ariv in the template: "nightfall" is not the end of Shabbat in every method
    // (Or HaChaim: tzeit 13.5 zmaniyot, Shabbat ends sunset + 30). The board always shows "צאת השבת".
  ];
}

/** Draft (wizard) -> complete settings, filling every missing field from the defaults. */
export function settingsFromDraft(d: SettingsDraft): SettingsV1 {
  const b = defaultSettings();
  const s: SettingsV1 = {
    shul: {...b.shul, ...d.shul} as SettingsV1['shul'],
    location: {...b.location, ...d.location} as SettingsV1['location'],
    community: {...b.community, ...d.community} as SettingsV1['community'],
    shabbat: {
      ...b.shabbat, ...d.shabbat,
      motzash: {...b.shabbat.motzash, ...d.shabbat?.motzash} as SettingsV1['shabbat']['motzash'],
      mode: {...b.shabbat.mode, ...d.shabbat?.mode} as SettingsV1['shabbat']['mode'],
    } as SettingsV1['shabbat'],
    zmanim: {...b.zmanim, ...d.zmanim} as SettingsV1['zmanim'],
    prayers: d.prayers ?? b.prayers,
    screens: d.screens ?? b.screens,
    display: {...b.display, ...d.display} as SettingsV1['display'],
    alerts: {...b.alerts, ...d.alerts} as SettingsV1['alerts'],
  };
  if (d.remotePinHash) s.remotePinHash = d.remotePinHash;
  if (s.shabbat.motzash.method === 'orHachaim30') delete (s.shabbat.motzash as {value?: number}).value;
  return s;
}

export const DAY_TYPE_LABEL: Record<PrayerDef['dayTypes'][number], string> = {
  weekday: 'חול', sunday: 'א׳', monday: 'ב׳', tuesday: 'ג׳', wednesday: 'ד׳', thursday: 'ה׳', friday: 'ו׳',
  erevShabbat: 'ערב שבת', shabbat: 'שבת', roshChodesh: 'ראש חודש', cholHamoed: 'חול המועד', erevChag: 'ערב חג',
  chag: 'חג', fast: 'תענית', chanukah: 'חנוכה', tishaBav: 'תשעה באב',
};
export const ZMAN_LABEL: Record<string, string> = {
  alot: 'עלות השחר', misheyakir: 'טלית ותפילין', sunrise: 'הנץ החמה', shmaMGA: 'סוף ק״ש מג״א', shmaGRA: 'סוף ק״ש גר״א',
  tfilaMGA: 'סוף תפילה מג״א', tfilaGRA: 'סוף תפילה גר״א', chatzot: 'חצות היום', minchaGedola: 'מנחה גדולה', minchaKetana: 'מנחה קטנה',
  plag: 'פלג המנחה', sunset: 'שקיעה', tzeit: 'צאת הכוכבים', tzeitRT: 'צאת הכוכבים ר״ת', chatzotNight: 'חצות הלילה',
};
