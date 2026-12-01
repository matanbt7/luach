// Settings + content documents (packages/contract, stored on the device) -> the board's config.
// Content is filtered for "now": expired or not-yet-started items are never shown.
import type {ContentV1, PrayerDef as DocPrayer, SettingsV1} from '@luach/contract';
import {HDate} from '@hebcal/core';
import {DAYS_HE, dayTypesFor, fmtTime, hebDateText, resolvePrayerTimes, yahrzeitThisYear, type DayType, type PrayerDef, type PrayerTimeSpec, civilDateIn} from '@luach/engine';
import {CITIES, cityId, defaultConfig, toBoardConfig, type DemoConfig} from './config';
import type {ThemeId} from './themes';

export function toEngineTime(t: DocPrayer['time']): PrayerTimeSpec {
  if (t.type === 'fixed') return {type: 'fixed', at: t.at};
  return {type: 'relative', zman: t.zman, offsetMin: t.offsetMin, round: t.round || 1, roundDir: t.roundDir, weekFixed: t.weekFixed};
}
export const toEnginePrayers = (ps: readonly DocPrayer[]): PrayerDef[] =>
  ps.map(p => ({name: p.name, dayTypes: p.dayTypes as DayType[], time: toEngineTime(p.time)}));

const until = (dateYmd: string | undefined, today: string): boolean => !dateYmd || today <= dateYmd;

const DAY_WORD: Partial<Record<DayType, string>> = {
  weekday: 'בימי חול', shabbat: 'בשבת', erevShabbat: 'ביום שישי', chag: 'בחג',
  sunday: 'ביום ראשון', monday: 'ביום שני', tuesday: 'ביום שלישי', wednesday: 'ביום רביעי', thursday: 'ביום חמישי', friday: 'ביום שישי',
};

export function configFromDocs(s: SettingsV1, content: ContentV1, now: Date): DemoConfig {
  const base = defaultConfig();
  const city = s.location.cityId ? CITIES.find(c => cityId(c) === s.location.cityId) : undefined;
  const m = s.shabbat.motzash;
  const havdalah: DemoConfig['havdalah'] =
    m.method === 'mins' ? {mins: m.value ?? 42}
      : m.method === 'rt' ? {mins: m.value ?? 72}
        : m.method === 'orHachaim30' ? {mins: 30}
          : {deg: m.value ?? 8.5};
  const cfg: DemoConfig = {
    ...base,
    shulName: s.shul.name,
    cityEn: city?.en ?? 'manual',
    nusach: s.community.profile === 'chassidic' ? 'sefard' : s.community.profile,
    zmanimProfile: s.community.zmanimProfile,
    candleMins: s.shabbat.candleMins,
    theme: s.display.theme as ThemeId,
    shabbatPolicy: s.shabbat.mode.policy,
    showClockOnShabbat: s.shabbat.mode.showClock,
    rotateSec: s.display.rotateSec,
    layout: s.display.layout,
    singlePage: s.display.singlePage,
    conduct: s.display.conduct ?? '',
    tachanunMinhagDays: s.community.tachanunNewDays === 'skip' ? 'skip' : 'say',
    prayers: toEnginePrayers(s.prayers),
    location: {
      lat: s.location.lat, lon: s.location.lon, elevation: Math.max(0, s.location.elevation), useElevation: s.location.useElevation,
      tzid: s.location.tzid, il: s.location.il, walledCity: s.location.walledCity, nameHe: city?.he ?? '',
    },
    omerWord: s.community.omerWord,
    havdalah,
    enterLeadMin: s.shabbat.mode.enterLeadMin,
    exitLagMin: s.shabbat.mode.exitLagMin,
    zmanimOffsets: s.zmanim.offsets,
    kiddushLevanaDays: s.community.kiddushLevanaDays,
    showModern: s.community.showModern,
    messages: [], mazaltov: [], shiurim: [],
  };

  const t = now.getTime();
  const today = (() => { const c = civilDateIn(now, s.location.tzid); return `${c.y}-${String(c.m).padStart(2, '0')}-${String(c.d).padStart(2, '0')}`; })();
  cfg.messages = content.messages
    .filter(x => (!x.from || Date.parse(x.from) <= t) && (!x.until || t < Date.parse(x.until)))
    .map(x => x.text);
  cfg.mazaltov = content.mazaltov.filter(x => until(x.until, today)).map(x => x.text);

  // shiurim: "title · teacher · when" (a relative time is resolved for today, so it is a real clock time)
  const engineCfg = toBoardConfig(cfg);
  const civil = civilDateIn(now, s.location.tzid);
  const todayTypes = dayTypesFor(civil, engineCfg);
  cfg.shiurim = content.shiurim.map(sh => {
    const types = sh.dayTypes as DayType[];
    const today = types.some(x => todayTypes.includes(x));
    let when = '';
    if (sh.time.type === 'fixed') when = sh.time.at;
    else if (today) {
      const r = resolvePrayerTimes([{name: sh.title, dayTypes: types, time: toEngineTime(sh.time)}], civil, engineCfg)[0];
      if (r && !isNaN(r.time.getTime())) when = fmtTime(r.time, s.location.tzid);
    }
    const day = types.length === 1 ? DAY_WORD[types[0]!] ?? '' : '';
    return [sh.title, sh.teacher, [day, when].filter(Boolean).join(' ')].filter(Boolean).join(' · ');
  });
  cfg.memorial = memorialThisWeek(content, civil);
  return cfg;
}

/**
 * Yahrzeits from today until `showDaysBefore` days ahead (Hebrew date of the CIVIL day: the board shows
 * the name during the week before; the yahrzeit itself begins the evening before). hebcal's rules for
 * Adar / 30 Cheshvan / 30 Kislev apply; a family's own date (overrideDate) wins.
 */
export function memorialThisWeek(content: ContentV1, civil: {y: number; m: number; d: number}): NonNullable<DemoConfig['memorial']> {
  const today = new HDate(new Date(civil.y, civil.m - 1, civil.d, 12));
  const out: {name: string; dateText: string; today: boolean; days: number}[] = [];
  for (const y of content.yahrzeits) {
    for (const hy of [today.getFullYear(), today.getFullYear() + 1]) {
      let date: HDate | undefined;
      if (y.overrideDate) {
        try { date = new HDate(y.overrideDate.day, y.overrideDate.month, hy); } catch { date = undefined; }
      } else if (y.date.type === 'hebrew') {
        // with no year, pick a year where that date exists (Adar II only in a leap year)
        const year = y.date.year ?? (y.date.month === 13 ? 5784 : 5785);
        date = yahrzeitThisYear(new HDate(y.date.day, y.date.month, year), hy);
      } else {
        const [yy, mm, dd] = y.date.date.split('-').map(Number) as [number, number, number];
        let death = new HDate(new Date(yy, mm - 1, dd, 12));
        if (y.date.afterSunset) death = death.next();
        date = yahrzeitThisYear(death, hy);
      }
      if (!date) continue;
      const days = date.deltaDays(today);
      if (days >= 0 && days <= y.showDaysBefore) { out.push({name: y.name, dateText: hebDateText(date, {year: false}), today: days === 0, days}); break; }
    }
  }
  return out.sort((a, b) => a.days - b.days).map(({name, dateText, today: t}) => ({name, dateText, today: t}));
}

export const WEEKDAY_LABEL = (n: number): string => `יום ${DAYS_HE[n]}`;
