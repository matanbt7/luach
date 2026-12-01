import {describe, expect, it} from 'vitest';
import {HDate} from '@hebcal/core';
import {defaultContent, defaultSettings, SettingsV1Schema, type ContentV1} from '@luach/contract';
import {civilOfHd} from '@luach/engine';
import {configFromDocs, memorialThisWeek} from '../src/docsMap';
import {computeModel} from '../src/model';
import {prayerTemplate, settingsFromDraft, locationOf, communityPreset} from '../src/admin/defaults';
import {CITIES} from '../src/config';

const civ = (hd: HDate) => civilOfHd(hd);
const content = (y: ContentV1['yahrzeits']): ContentV1 => ({...defaultContent(), yahrzeits: y});

describe('yahrzeits on the board', () => {
  it('Hebrew date: shown during the week before, flagged on the day', () => {
    const c = content([{id: 'a', name: 'ר׳ יוסף', date: {type: 'hebrew', day: 25, month: 9}, showDaysBefore: 7}]);
    expect(memorialThisWeek(c, civ(new HDate(17, 'Kislev', 5787)))).toEqual([]);
    expect(memorialThisWeek(c, civ(new HDate(18, 'Kislev', 5787)))).toEqual([{name: 'ר׳ יוסף', dateText: 'כ״ה כסלו', today: false}]);
    expect(memorialThisWeek(c, civ(new HDate(25, 'Kislev', 5787)))[0]!.today).toBe(true);
    expect(memorialThisWeek(c, civ(new HDate(26, 'Kislev', 5787)))).toEqual([]);
  });
  it('civil date after sunset moves to the next Hebrew day', () => {
    // 4.12.2026 = 24 Kislev 5787; after sunset -> 25 Kislev
    const c = content([{id: 'b', name: 'א', date: {type: 'civil', date: '2026-12-04', afterSunset: true}, showDaysBefore: 0}]);
    expect(memorialThisWeek(c, civ(new HDate(25, 'Kislev', 5788)))).toHaveLength(1);
    const before = content([{id: 'b', name: 'א', date: {type: 'civil', date: '2026-12-04', afterSunset: false}, showDaysBefore: 0}]);
    expect(memorialThisWeek(before, civ(new HDate(24, 'Kislev', 5788)))).toHaveLength(1);
  });
  it('the family date (override) wins', () => {
    const c = content([{id: 'c', name: 'ב', date: {type: 'hebrew', day: 1, month: 7}, overrideDate: {day: 5, month: 8}, showDaysBefore: 0}]);
    expect(memorialThisWeek(c, civ(new HDate(5, 'Cheshvan', 5787)))).toHaveLength(1);
  });
});

describe('settings documents -> board', () => {
  it('a wizard result is valid settings and renders a full board', () => {
    const city = CITIES.find(c => c.en === 'Kfar Saba')!;
    const {motzash, ...community} = communityPreset('ashkenaz');
    const s = settingsFromDraft({shul: {name: 'בית הכנסת'}, location: locationOf(city), community, shabbat: {candleMins: 18, motzash}, prayers: prayerTemplate({shacharit: '06:30', minchaBeforeSunset: 15, arvit: 'tzeit', shabbatShacharit: '08:00'})});
    expect(SettingsV1Schema.safeParse(s).success).toBe(true);
    const now = new Date('2026-11-30T07:10:00Z');
    const m = computeModel(now, configFromDocs(s, defaultContent(), now));
    expect(m.cityHe).toBe('כפר סבא');
    expect(m.todayPrayers.map(p => p.l)).toEqual(['שחרית', 'מנחה', 'ערבית']);
    expect(m.shabbat.prayers.at(-1)!.l).toBe('צאת השבת');
  });
  it('default settings (Jerusalem) are valid and render', () => {
    const s = defaultSettings();
    const now = new Date('2026-11-30T07:10:00Z');
    expect(() => computeModel(now, configFromDocs(s, defaultContent(), now))).not.toThrow();
  });
});
