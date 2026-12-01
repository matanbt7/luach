// @luach/engine: pure calendar computations for the shul board.
// TypeScript port of lab/shul-engine.mjs + lab/zmanim-profiles.mjs (same exported names and
// behaviour; Hebrew output identical), plus holyWindows / dayContext / prayerTimes.
// Rule: no clock reads in here. Every function takes the instant or date it works on.
import './polyfills'; // must stay first (Chromium < 98: structuredClone for @hebcal/learning + leyning)
export {clonePlain} from './polyfills';
export type {BoardConfig, Civil, ZmanKey, Nusach, ZmanimProfileName, EngineLocale} from './types';
export {HE, DAYS_HE, DAYS_EN, stripNikud, langOf, hebcalLocale, dayName} from './text';
export {civilDateIn, fmtTime, fmtTimeRounded, hdOfCivil, civilOfHd, tzOffsetMinutes, zonedTime, localMinutesOfDay, addMinutes} from './time';
export {makeLocation, useElev, zmanimOn} from './location';
export {effectiveHebrewDate, hebDateText} from './hebrewDate';
export type {EffectiveHebrewDate} from './hebrewDate';
export {safeElevation, makeZmanim, PROFILES, LABELS_HE, zmanimByProfile} from './zmanimProfiles';
export type {ZmanimProfile, ProfileZmanim} from './zmanimProfiles';
export {ZMANIM_DEFS, ZMAN_KEYS, ZMANIM_LABELS_EN, ZMAN_ROUNDING, zmanText, zmanimFor, zmanOn} from './zmanim';
export type {ZmanDef, ZmanEntry} from './zmanim';
export {upcomingShabbat, shabbatReading, shabbatTimes, shabbatTitles, candleLightingOn} from './shabbat';
export type {ShabbatReading, ShabbatTimes} from './shabbat';
export {mevarchim, moladText} from './mevarchim';
export type {MevarchimInfo, MoladText} from './mevarchim';
export {omerFor} from './omer';
export type {OmerInfo} from './omer';
export {tefillah} from './tefillah';
export type {TefillahInfo} from './tefillah';
export {tefillahDisplay, talUmatarStart} from './tefillahDisplay';
export type {DisplayItem, DisplayEmphasis} from './tefillahDisplay';
export {chanukahDay, chanukahCandlesTonight} from './chanukah';
export {learning, yahrzeitThisYear, kiddushLevana} from './learning';
export type {LearningInfo, KiddushLevanaTimes} from './learning';
export {boardData} from './board';
export type {BoardData} from './board';
export {holyWindows, isMelachaDay, chagEventsOn, motzaei} from './holyWindows';
export type {HolyWindow, HolyWindowOptions, ExitMethod} from './holyWindows';
export {dayContext, publicFastOn, tishaBavDay} from './dayContext';
export type {DayContext} from './dayContext';
export {resolvePrayerTimes, dayTypesFor, DAY_TYPE_PRIORITY, roundToLocal, WEEKDAY_NAMES, isPlainWeekday} from './prayerTimes';
export type {DayType, PrayerDef, PrayerTimeSpec, ResolvedPrayer, WeekdayName} from './prayerTimes';
