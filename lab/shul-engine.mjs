// shul-engine.mjs: reference engine for a synagogue display board ("לוח בית כנסת").
// Every calendar fact comes from @hebcal/* libraries (verified against pyluach, convertdate,
// kosher-zmanim and a first-principles molad calculation; see verify.py).
// Rules the libraries do not cover (tefillah additions, Birkat HaChodesh wording,
// Hebrew day switch at sunset) are written here, with their sources in the comments.
//
// Requires: npm i @hebcal/core @hebcal/leyning @hebcal/learning   (Node >= 22, ESM)

import {
  HDate, HebrewCalendar, Location, Zmanim, Molad, OmerEvent, flags, months,
  tachanun as hcTachanun, hallel as hcHallel, getHolidaysOnDate, gematriya, DailyLearning, Locale,
} from '@hebcal/core';
import {getLeyningOnDate} from '@hebcal/leyning';
import '@hebcal/learning';
import {PROFILES, safeElevation} from './zmanim-profiles.mjs';

export const HE = 'he-x-NoNikud'; // Hebrew without nikud. Use 'he' for nikud.
const DAYS_HE = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];

// ---------------------------------------------------------------- config
/**
 * @typedef {Object} BoardConfig
 * @property {number} latitude
 * @property {number} longitude
 * @property {number} [elevation]       meters, used only if useElevation
 * @property {string} tzid              IANA time zone, e.g. 'Asia/Jerusalem'
 * @property {boolean} il               Israel schedule (1 day Yom Tov, Israeli parsha)
 * @property {string} [cityName]
 * @property {'ashkenaz'|'sefard'|'edot'|'chabad'|'teiman'} [nusach]
 * @property {number} [candleLightingMins]  default 18 abroad, 20 IL, 40 Jerusalem, 30 Haifa
 * @property {number} [havdalahMins]   e.g. 42/50/72; omit for tzeit 8.5 degrees
 * @property {number} [havdalahDeg]    default 8.5
 * @property {boolean} [walledCity]     Jerusalem: Purim on 15 Adar (Shushan Purim)
 * @property {'sunset'|'tzeit'} [hebrewDaySwitch]  when the board flips to the next Hebrew date
 * @property {boolean} [useElevation]
 */

export function makeLocation(cfg) {
  // hebcal throws "elevation must be zero or positive": Beit She'an (-120 m), Tiberias, Dead Sea.
  // Clamp to 0 (sea level), the same as the published luach sites do (verified vs karvenu.co.il).
  return new Location(cfg.latitude, cfg.longitude, cfg.il, cfg.tzid, cfg.cityName,
    cfg.il ? 'IL' : undefined, undefined, safeElevation(cfg.elevation));
}

// ---------------------------------------------------------------- time helpers
/** Civil Y/M/D of an instant in the board's time zone (never trust the PC's own TZ). */
export function civilDateIn(now, tzid) {
  const p = new Intl.DateTimeFormat('en-CA', {timeZone: tzid, year: 'numeric', month: '2-digit', day: '2-digit'})
    .formatToParts(now).reduce((a, x) => (a[x.type] = x.value, a), {});
  return {y: +p.year, m: +p.month, d: +p.day};
}
export function fmtTime(date, tzid) {
  if (!date || isNaN(date)) return '—';
  return new Intl.DateTimeFormat('he-IL', {timeZone: tzid, hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).format(date);
}
const hdOfCivil = ({y, m, d}) => new HDate(new Date(y, m - 1, d));

// ---------------------------------------------------------------- Hebrew date
/**
 * The Hebrew date to show right now. The Hebrew day starts at nightfall, so after
 * sunset (or tzeit, by config) the board shows tomorrow's Hebrew date.
 * Everything "Hebrew" (Omer, Chanukah candle count, Yom Tov, yahrzeit) must use this,
 * not the civil date: a common bug in shul boards.
 */
export function effectiveHebrewDate(now, cfg) {
  const civil = civilDateIn(now, cfg.tzid);
  const hd = hdOfCivil(civil);
  const z = new Zmanim(makeLocation(cfg), hd, !!cfg.useElevation && safeElevation(cfg.elevation) > 0);
  const switchAt = cfg.hebrewDaySwitch === 'tzeit' ? z.tzeit(8.5) : z.sunset();
  const after = now >= switchAt;
  return {hd: after ? hd.next() : hd, civilHd: hd, afterSwitch: after, civil};
}

/** "ה' כסלו תשפ"ז". Hebrew numerals use geresh/gershayim (׳ ״), 15 = ט״ו, 16 = ט״ז. */
export function hebDateText(hd, {nikud = false, year = true} = {}) {
  return hd.renderGematriya(!nikud, !year);
}

// ---------------------------------------------------------------- zmanim
export const ZMANIM_DEFS = [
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

/**
 * Zmanim for a civil date. `offsets` lets the gabbai align with the local luach (minutes).
 * cfg.zmanimProfile: 'gra' (default) | 'orHachaim' | 'chazonShamayim' | 'baalHatanya'
 * (see zmanim-profiles.mjs; orHachaim verified vs karvenu.co.il within 0.5 min).
 */
export function zmanimFor(civil, cfg, {keys, offsets = {}} = {}) {
  const z = new Zmanim(makeLocation(cfg), hdOfCivil(civil), !!cfg.useElevation && safeElevation(cfg.elevation) > 0);
  const prof = cfg.zmanimProfile && cfg.zmanimProfile !== 'gra' ? PROFILES[cfg.zmanimProfile].compute(z) : null;
  return ZMANIM_DEFS.filter(([k]) => !keys || keys.includes(k)).map(([key, he, fn]) => {
    let t = prof && prof[key] ? prof[key] : fn(z);
    // chatzot of the COMING night: midpoint of today's sunset and tomorrow's sunrise
    // (hebcal's chatzotNight() is the night before this day)
    if (key === 'chatzotNight') {
      const zt = new Zmanim(makeLocation(cfg), hdOfCivil(civil).next(), !!cfg.useElevation && safeElevation(cfg.elevation) > 0);
      t = new Date((z.sunset().getTime() + zt.sunrise().getTime()) / 2);
    }
    if (offsets[key]) t = new Date(t.getTime() + offsets[key] * 60000);
    return {key, he, time: t, text: fmtTime(t, cfg.tzid)};
  });
}

// ---------------------------------------------------------------- Shabbat & parsha
/** Upcoming Shabbat (today if today is Shabbat). */
export function upcomingShabbat(hd) {
  return hd.getDay() === 6 ? hd : hd.onOrAfter(6);
}

function haftaraFor(leyning, nusach) {
  if (!leyning) return null;
  if (nusach === 'chabad' && leyning.chabad) return leyning.chabad;
  if ((nusach === 'sefard' || nusach === 'edot' || nusach === 'teiman') && leyning.sephardic) return leyning.sephardic;
  return leyning.haftara ?? null;
}

/** Parsha/holiday name, Torah reading and haftarah for a Shabbat. */
export function shabbatReading(sat, cfg) {
  // 'he-x-NoNikud' gives book/verse text in plain Hebrew; ley.name.he always has nikud.
  const ley = getLeyningOnDate(sat, cfg.il, false, HE);
  const parshaEv = HebrewCalendar.calendar({start: sat, end: sat, sedrot: true, il: cfg.il, noHolidays: true})
    .find(e => e.getFlags() & flags.PARSHA_HASHAVUA);
  const hol = getHolidaysOnDate(sat, cfg.il) ?? [];
  const special = hol.filter(e => e.getFlags() & flags.SPECIAL_SHABBAT);
  // when a holiday replaces the parsha, name it from the core event (correct plain spelling:
  // stripping nikud from "חֹל" gives the wrong "חל")
  const holidayName = hol.find(e => e.getFlags() & (flags.CHAG | flags.CHOL_HAMOED))?.render(HE);
  return {
    parsha: parshaEv ? parshaEv.render(HE) : null,            // null when a Yom Tov replaces the parsha
    readingName: parshaEv ? parshaEv.render(HE) : (holidayName ?? (ley ? stripNikud(ley.name.he) : null)),
    torah: ley ? stripNikud(ley.summary) : null,
    haftara: stripNikud(haftaraFor(ley, cfg.nusach)),
    haftaraAshkenaz: stripNikud(ley?.haftara),
    haftaraSefard: stripNikud(ley?.sephardic ?? ley?.haftara),
    haftaraChabad: stripNikud(ley?.chabad ?? ley?.haftara),
    reason: ley?.reason ?? {},
    specialShabbat: special.map(e => e.render(HE)),
  };
}

/** Candle lighting (Friday / Erev Yom Tov) and havdalah for the coming Shabbat. */
export function shabbatTimes(sat, cfg) {
  const opts = {
    start: sat.prev(), end: sat, location: makeLocation(cfg), candlelighting: true, il: cfg.il,
    noHolidays: false, useElevation: !!cfg.useElevation,
  };
  if (cfg.candleLightingMins != null) opts.candleLightingMins = cfg.candleLightingMins;
  if (cfg.havdalahMins != null) opts.havdalahMins = cfg.havdalahMins;
  else if (cfg.havdalahDeg != null) opts.havdalahDeg = cfg.havdalahDeg;
  const evs = HebrewCalendar.calendar(opts);
  const candles = evs.find(e => e.getDesc() === 'Candle lighting');
  const havdalah = evs.find(e => e.getDesc() === 'Havdalah');
  const elev = !!cfg.useElevation && safeElevation(cfg.elevation) > 0;
  const z = new Zmanim(makeLocation(cfg), sat, elev);
  // hebcal QUIRK: in Israel candleLightingMins === 18 is silently replaced by the Israeli default
  // (20, or 40/30 only when the city NAME is exactly 'Jerusalem'/'Haifa' or by geonameid).
  // So recompute every pre-sunset lighting ourselves from the configured minutes.
  // (A lighting after nightfall, e.g. Yom Tov sheni / motzaei Shabbat, is kept from hebcal.)
  let candleTime = candles?.eventTime ?? null;
  if (candles && cfg.candleLightingMins != null) {
    const zc = new Zmanim(makeLocation(cfg), candles.getDate(), elev);
    if (candleTime < zc.sunset()) candleTime = zc.sunsetOffset(-Math.abs(cfg.candleLightingMins), true); // floors to the minute
  }
  return {
    candleLighting: candleTime,
    havdalah: havdalah?.eventTime ?? null,
    havdalahRabbeinuTam: z.sunsetOffset(72, false),
  };
}

// ---------------------------------------------------------------- Birkat HaChodesh
/**
 * Data for Shabbat Mevarchim. Hebcal marks it (no Mevarchim before Tishrei).
 * Rosh Chodesh is 2 days when the previous month has 30 days (30th + 1st).
 * Molad: traditional calculation, in "Jerusalem time" as printed in all luachot.
 * Never convert it with DST. Hours here are civil (00-23 from midnight).
 */
export function mevarchim(sat, cfg) {
  const ev = (HebrewCalendar.calendar({start: sat, end: sat, shabbatMevarchim: true, il: cfg.il, noHolidays: true}) ?? [])
    .find(e => e.getFlags() & flags.SHABBAT_MEVARCHIM);
  if (!ev) return null;
  // the month being blessed starts within the next 7 days
  let d = sat.next();
  while (d.getDate() !== 1) d = d.next();
  const first = d;
  const monthHe = Locale.gettext(first.getMonthName(), HE);
  const prevLen = HDate.daysInMonth(first.prev().getMonth(), first.prev().getFullYear());
  const rcDays = prevLen === 30 ? [first.prev(), first] : [first];
  const dayNames = rcDays.map(x => DAYS_HE[x.getDay()]);
  const mol = new Molad(first.getFullYear(), first.getMonth());
  return {
    month: monthHe,
    roshChodeshDays: rcDays,
    announcement: `ראש חודש ${monthHe} יהיה ביום ${dayNames.join(' וביום ')}`,
    molad: moladText(mol),
  };
}

export function moladText(mol) {
  const dow = mol.getDow(), h = mol.getHour(), min = mol.getMinutes(), ch = mol.getChalakim();
  // Hebrew day begins at night: civil Monday 22:27 is "ליל שלישי".
  const night = h >= 18 || h < 6;
  const hebDay = h >= 18 ? DAYS_HE[(dow + 1) % 7] : DAYS_HE[dow];
  const partOfDay = h < 6 ? 'לפנות בוקר' : h < 12 ? 'בבוקר' : h < 18 ? 'אחר הצהריים' : 'בערב';
  const h12 = ((h + 11) % 12) + 1;
  return {
    dow, hour: h, minutes: min, chalakim: ch,
    short: `יום ${DAYS_HE[dow]} ${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')} ו-${ch} חלקים`,
    traditional: `המולד יהיה ${night && h >= 18 ? `בליל ${hebDay}` : `ביום ${DAYS_HE[dow]}`}, בשעה ${h12} ו-${min} דקות ${partOfDay} ו-${ch} חלקים`,
  };
}

// ---------------------------------------------------------------- Omer
/**
 * Omer count for a Hebrew date (16 Nisan..5 Sivan). At night show the NEXT day's count.
 * Final word: Shulchan Aruch 489:1 writes "בעומר"; Mishna Berura 489:8: "ברוב פוסקים הנוסח לעומר",
 * only lechatchila, either is valid. Siddurim differ even within one nusach, so it is a shul
 * setting (cfg.omerWord), not derived from nusach. 'ashkenaz' kept as a legacy alias for בעומר.
 */
export function omerFor(hd, omerWord = 'לעומר') {
  if (omerWord === 'ashkenaz') omerWord = 'בעומר';
  if (omerWord !== 'בעומר') omerWord = 'לעומר';
  const start = new HDate(15, months.NISAN, hd.getFullYear());
  const n = hd.deltaDays(start);
  if (n < 1 || n > 49) return null;
  const ev = new OmerEvent(hd, n);
  let text = stripNikud(ev.getTodayIs('he'));
  if (omerWord === 'בעומר') text = text.replace(/לעומר$/, 'בעומר');
  return {day: n, weeks: Math.floor(n / 7), days: n % 7, text, sefira: stripNikud(ev.sefira('he')), short: `${gematriya(n)} ${omerWord}`};
}

// ---------------------------------------------------------------- Tefillah additions
/**
 * What changes in today's tefillah. Uses the EFFECTIVE Hebrew date (after sunset = next day).
 * Sources: SA OC 114 (rain), 117 (tal umatar), 422/490 (yaaleh veyavo), 682/693 (al hanisim),
 * 565-566 (aneinu); hebcal tachanun()/hallel() for those.
 */
export function tefillah(hd, cfg) {
  const il = cfg.il;
  const y = hd.getFullYear();
  const evs = getHolidaysOnDate(hd, il) ?? [];
  const has = f => evs.some(e => e.getFlags() & f);
  const desc = evs.map(e => e.getDesc());

  // משיב הרוח ומוריד הגשם: Musaf Shmini Atzeret (22 Tishrei) .. Musaf 1st day Pesach (15 Nisan)
  const rainStart = new HDate(22, months.TISHREI, y);
  const rainEnd = new HDate(15, months.NISAN, y);
  const inRain = hd.getMonth() >= 7 ? hd.deltaDays(rainStart) >= 0 : hd.deltaDays(rainEnd) <= 0;
  let geshem = inRain ? 'משיב הרוח ומוריד הגשם' : (cfg.nusach === 'ashkenaz' && !il ? '(אין אומרים)' : 'מוריד הטל');
  let geshemNote = null;
  if (hd.isSameDate(rainStart)) geshemNote = 'מתחילים במוסף';
  if (hd.isSameDate(rainEnd)) geshemNote = 'מפסיקים במוסף';

  // ותן טל ומטר. Israel: from Maariv of 7 Cheshvan. Diaspora: Maariv of Dec 4, or Dec 5 when the
  // next civil year is a leap year (rule valid 1900-2099). Until Mincha of Erev Pesach.
  const talEnd = new HDate(14, months.NISAN, y);
  let talStart;
  if (il) talStart = new HDate(7, months.CHESHVAN, y);
  else {
    // civil year in which this Hebrew year's autumn falls (NOT hd's civil year: Tevet-Adar are in January-March)
    const gy = new HDate(1, months.TISHREI, y).greg().getFullYear();
    const nextLeap = ((gy + 1) % 4 === 0 && (gy + 1) % 100 !== 0) || (gy + 1) % 400 === 0;
    // Maariv on civil Dec 4 evening = Hebrew day of civil Dec 5
    talStart = new HDate(new Date(gy, 11, nextLeap ? 6 : 5));
  }
  const inTal = hd.getMonth() >= 7 ? hd.deltaDays(talStart) >= 0 : hd.deltaDays(talEnd) <= 0;

  const roshChodesh = has(flags.ROSH_CHODESH);
  const cholHamoed = has(flags.CHOL_HAMOED);
  const yomTov = has(flags.CHAG);
  // NOT desc.startsWith('Chanukah'): hebcal puts "Chanukah: 1 Candle" on 24 Kislev (the evening
  // of the first lighting), which would wrongly say Al HaNissim on the daytime of 24 Kislev.
  const chanukah = chanukahDay(hd) != null;
  const purim = cfg.walledCity ? desc.includes('Shushan Purim') || desc.includes('Purim Meshulash') && hd.getDay() === 6
    : desc.includes('Purim');
  // Ta'anit Bechorot is flagged MINOR_FAST by hebcal but has no public Aneinu
  // also not Yom Kippur Katan / BeHaB (private fasts; hebcal flags them MINOR_FAST too)
  const fast = evs.some(e => (e.getFlags() & flags.MINOR_FAST)
      && !(e.getFlags() & (flags.YOM_KIPPUR_KATAN | flags.BEHAB))
      && e.getDesc() !== "Ta'anit Bechorot")
    || desc.some(d => d.startsWith("Tish'a B'Av"));
  const tach = hcTachanun(hd, il);
  const hal = hcHallel(hd, il);
  // Yom HaAtzmaut / Yom Yerushalayim: Hallel and Tachanun depend on the community's minhag
  const modernMinhag = desc.some(d => d === "Yom HaAtzma'ut" || d === 'Yom Yerushalayim');

  return {
    mashivHaruach: geshem, mashivHaruachNote: geshemNote,
    talUmatar: inTal, talUmatarText: inTal ? 'ותן טל ומטר לברכה' : (cfg.nusach === 'ashkenaz' ? 'ותן ברכה' : 'ברכנו'),
    yaalehVeyavo: roshChodesh || cholHamoed || yomTov,
    alHanisim: chanukah || purim,
    aneinu: fast,
    hallel: hal === 2 ? 'הלל שלם' : hal === 1 ? 'חצי הלל' : null,
    // allCongregations=false: some communities skip Tachanun today (Isru Chag, Pesach Sheni,
    // 1-12 Sivan, Yom HaAtzmaut...). Show "לפי מנהג המקום" or apply the shul's setting.
    tachanun: {shacharit: tach.shacharit, mincha: tach.mincha, allCongregations: tach.allCongs},
    minhagDependent: modernMinhag || !tach.allCongs && (tach.shacharit || tach.mincha),
  };
}

// ---------------------------------------------------------------- Chanukah
/** Day of Chanukah (1-8) for a Hebrew date, or null. 25 Kislev .. 2 or 3 Tevet. */
export function chanukahDay(hd) {
  const start = new HDate(25, months.KISLEV, hd.getMonth() === months.TEVET ? hd.getFullYear() : hd.getFullYear());
  const n = hd.deltaDays(start) + 1;
  return n >= 1 && n <= 8 ? n : null;
}
/** Candles to light on the evening of this CIVIL day (1-8), or null. Evening of 24 Kislev = 1. */
export function chanukahCandlesTonight(civilHd) {
  const d = chanukahDay(civilHd.next());
  return d;
}

// ---------------------------------------------------------------- Shabbat title
/** "שבת חנוכה", "שבת ראש חודש", "שבת מחר חודש", "שבת חול המועד" + special Shabbatot. */
export function shabbatTitles(sat, cfg) {
  const titles = [];
  const evs = getHolidaysOnDate(sat, cfg.il) ?? [];
  for (const e of evs) if (e.getFlags() & flags.SPECIAL_SHABBAT) titles.push(e.render(HE));
  if (chanukahDay(sat)) titles.push('שבת חנוכה');
  if (evs.some(e => e.getFlags() & flags.ROSH_CHODESH)) titles.push('שבת ראש חודש');
  else if ((getHolidaysOnDate(sat.next(), cfg.il) ?? []).some(e => e.getFlags() & flags.ROSH_CHODESH)) titles.push('מחר חודש');
  if (evs.some(e => e.getFlags() & flags.CHOL_HAMOED)) titles.push('שבת חול המועד');
  return titles;
}

// ---------------------------------------------------------------- Learning
export function learning(hd, il) {
  const out = {};
  for (const [key, cal] of [['dafYomi', 'dafyomi'], ['mishnaYomi', 'mishnayomi'], ['rambam', 'rambam1'],
    ['nachYomi', 'nachyomi'], ['yerushalmi', 'yerushalmi-vilna'], ['tehillim', 'psalms'],
    ['pirkeiAvot', 'pirkeiavotsummer'], ['chofetzChaim', 'chofetzchaim']]) {
    const ev = DailyLearning.lookup(cal, hd, il);
    if (ev) out[key] = ev.render(HE);
  }
  return out;
}

// ---------------------------------------------------------------- Yahrzeits
/**
 * Yahrzeit for this Hebrew year. Pass the Hebrew date of death (or a civil date AND
 * whether death was after sunset). Uses hebcal's Ashkenazi rules for Adar / 30 Cheshvan /
 * 30 Kislev. Customs differ (Sefardim: Adar II, some: both Adars): show and let the family decide.
 */
export function yahrzeitThisYear(deathHd, hyear) {
  return HebrewCalendar.getYahrzeit(hyear, deathHd);
}

// ---------------------------------------------------------------- Kiddush Levana
export function kiddushLevana(hd) {
  const mol = new Molad(hd.getFullYear(), hd.getMonth());
  const toDate = zdt => new Date(zdt.epochMilliseconds);
  return {
    from3: toDate(mol.getTchilasZmanKidushLevana3Days()),
    from7: toDate(mol.getTchilasZmanKidushLevana7Days()),
    untilMaharil: toDate(mol.getSofZmanKidushLevanaBetweenMoldos()),
    until15: toDate(mol.getSofZmanKidushLevana15Days()),
  };
}

// ---------------------------------------------------------------- everything for the screen
export function boardData(now, cfg) {
  const {hd, civilHd, afterSwitch, civil} = effectiveHebrewDate(now, cfg);
  const sat = upcomingShabbat(civilHd);
  const today = (getHolidaysOnDate(hd, cfg.il) ?? [])
    .filter(e => !(e.getFlags() & flags.MODERN_HOLIDAY) || cfg.showModern !== false)
    .filter(e => !(e.getFlags() & flags.CHANUKAH_CANDLES)); // candle labels belong to the civil evening
  const upcoming = HebrewCalendar.calendar({start: hd.next(), end: hd.add(14), il: cfg.il, noModern: cfg.showModern === false})
    .map(e => ({date: e.getDate(), dateText: hebDateText(e.getDate(), {year: false}), name: e.render(HE)}));
  return {
    now,
    civil,
    weekday: DAYS_HE[civilHd.getDay()],
    hebrewDate: hebDateText(hd),
    afterSunset: afterSwitch,
    holidaysToday: today.map(e => e.render(HE)).concat(chanukahDay(hd) ? [`חנוכה יום ${gematriya(chanukahDay(hd))}`] : []),
    chanukahCandlesTonight: chanukahCandlesTonight(civilHd),
    upcoming,
    zmanim: zmanimFor(civil, cfg, {offsets: cfg.zmanimOffsets}),
    shabbat: {date: sat, dateText: hebDateText(sat, {year: false}), titles: shabbatTitles(sat, cfg), ...shabbatReading(sat, cfg), ...shabbatTimes(sat, cfg), mevarchim: mevarchim(sat, cfg)},
    omer: omerFor(hd, cfg.omerWord ?? (cfg.nusach === 'ashkenaz' ? 'בעומר' : 'לעומר')),
    tefillah: tefillah(hd, cfg),
    learning: learning(civilHd, cfg.il), // daily learning follows the civil day
  };
}

function stripNikud(s) {
  // strip cantillation + vowel points, but keep maqaf (U+05BE) and sof pasuq
  return typeof s === 'string' ? s.replace(/[֑-ׇֽֿׁׂׅׄ]/g, '') : s;
}
