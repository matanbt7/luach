// Board model: everything the screens show at one instant, computed ONLY from @luach/engine.
// Display rules (knowledge/18-display-rules.md): one coherent instant, seasonal pairs exclusive,
// exceptions only, and if unsure, don't show.
import {HDate, gematriya} from '@hebcal/core';
import {
  DAYS_HE, chagEventsOn, civilDateIn, isPlainWeekday, civilOfHd, dayContext, fmtTime, fmtTimeRounded, hebDateText, holyWindows, learning, mevarchim, omerFor,
  hebcalLocale, resolvePrayerTimes, shabbatReading, shabbatTimes, shabbatTitles, stripNikud, tefillahDisplay, upcomingShabbat, zmanText, zmanimFor,
  type BoardConfig, type Civil, type DayContext, type DisplayItem, type HolyWindow, type ResolvedPrayer, type ZmanKey,
} from '@luach/engine';
import {PROFILE_SHORT, cityOf, toBoardConfig, type DemoConfig} from './config';

export interface Row {l: string; v: string; hi?: boolean}

export type ScreenId = 'main' | 'zmanim' | 'prayers' | 'shabbat' | 'today' | 'messages' | 'learning' | 'omer' | 'chanukah' | 'memorial';
export const SCREEN_LABEL: Record<ScreenId, string> = {
  main: 'מסך ראשי', zmanim: 'זמני היום', prayers: 'זמני תפילות', shabbat: 'שבת', today: 'בתפילה היום',
  messages: 'הודעות', learning: 'לימוד יומי', omer: 'ספירת העומר', chanukah: 'חנוכה', memorial: 'נר נשמה',
};

export interface ShabbatInfo {
  name: string;
  /** a weekly parsha (not a holiday reading, which differs per day of a Yom Tov run) */
  isParsha: boolean; titles: string; candles: string; havdalah: string; rt: string;
  torah: string; haftara: string; maftir: string;
  side: {title: string; main: string; sub: string} | null;
  /** Shabbat tefillah changes (al hanisim / ya'aleh veyavo / hallel), exceptions only */
  note: string;
  prayers: Row[];
}

export interface BoardModel {
  now: Date;
  cfg: BoardConfig;
  ctx: DayContext;
  timeText: string;
  dayLabel: string;
  dateText: string;
  cityHe: string;
  next: {label: string; text: string} | null;
  prayersTitle: string;
  todayPrayers: Row[];
  shabbatPrayers: Row[];
  zmanimTitle: string;
  zmanimShort: Row[];
  zmanimAll: Row[];
  profileNote: string;
  shabbat: ShabbatInfo;
  tefillah: DisplayItem[];
  /** tefillah items worth calling out: everything except the routine season pair (see isRoutine) */
  exceptions: DisplayItem[];
  todayItems: Row[];
  ribbon: string[];
  omer: {label: string; day: number; word: string; text: string; sefira: string} | null;
  chanukah: {lit: number; title: string; note: string; sub: string} | null;
  learning: Row[];
  messages: string[];
  screens: ScreenId[];
  holy: HolyInfo | null;
  classic: ClassicInfo;
}

/** Data for the one-page "classic" layout (the common Israeli shul-board arrangement). */
export interface ClassicInfo {
  /** 12 zmanim around the clock, market abbreviations (סוזק״ש, צאה״כ) */
  zmanim: Row[];
  /** fixed box of today's special reminders: Omer, Chanukah, al hanisim, start of tal/geshem... */
  reminders: string[];
  ribbon: string[];
  conduct: string;
  mazaltov: string[];
  shiurim: string[];
  memorial: {name: string; dateText: string; today: boolean}[];
}

export interface HolyInfo {
  window: HolyWindow;
  title: string;
  datesText: string;
  rows: Row[];
  reading: {name: string; torah: string; haftara: string; maftir: string} | null;
  prayers: Row[];
  /** tefillah changes, one line per day when the run has several days */
  notes: string[];
  dayLabel: string;
  greeting: string;
  caption: string;
}

const ZMAN_LABEL: Record<ZmanKey, string> = {
  alot: 'עלות השחר', misheyakir: 'זמן טלית ותפילין', sunrise: 'הנץ החמה', shmaMGA: 'סוף זמן ק״ש מג״א',
  shmaGRA: 'סוף זמן ק״ש גר״א', tfilaMGA: 'סוף זמן תפילה מג״א', tfilaGRA: 'סוף זמן תפילה גר״א', chatzot: 'חצות היום',
  minchaGedola: 'מנחה גדולה', minchaKetana: 'מנחה קטנה', plag: 'פלג המנחה', sunset: 'שקיעה', tzeit: 'צאת הכוכבים',
  tzeitRT: 'צאת הכוכבים ר״ת', chatzotNight: 'חצות הלילה',
};
const CLASSIC_KEYS: ZmanKey[] = ['alot', 'misheyakir', 'sunrise', 'shmaMGA', 'shmaGRA', 'tfilaGRA', 'chatzot', 'minchaGedola', 'minchaKetana', 'plag', 'sunset', 'tzeit'];
const CLASSIC_LABEL: Partial<Record<ZmanKey, string>> = {
  misheyakir: 'טלית ותפילין', shmaMGA: 'סוזק״ש מג״א', shmaGRA: 'סוזק״ש גר״א', tfilaGRA: 'סוז״ת גר״א', tzeit: 'צאה״כ',
};
const SHORT_KEYS: ZmanKey[] = ['alot', 'misheyakir', 'sunrise', 'shmaMGA', 'shmaGRA', 'tfilaGRA', 'chatzot', 'minchaGedola', 'plag', 'sunset', 'tzeit'];
const SHORT_LABEL: Partial<Record<ZmanKey, string>> = {misheyakir: 'טלית ותפילין', shmaMGA: 'סוף ק״ש מג״א', shmaGRA: 'סוף ק״ש גר״א', tfilaGRA: 'סוף זמן תפילה'};
const ALL_KEYS: ZmanKey[] = ['alot', 'misheyakir', 'sunrise', 'shmaMGA', 'shmaGRA', 'tfilaMGA', 'tfilaGRA', 'chatzot', 'minchaGedola', 'minchaKetana', 'plag', 'sunset', 'tzeit', 'tzeitRT'];

const LEARNING_LABEL: [keyof ReturnType<typeof learning>, string][] = [
  ['dafYomi', 'דף יומי'], ['mishnaYomi', 'משנה יומית'], ['rambam', 'רמב״ם יומי'], ['nachYomi', 'נ״ך יומי'],
  ['yerushalmi', 'ירושלמי יומי'], ['tehillim', 'תהילים'], ['chofetzChaim', 'חפץ חיים'], ['pirkeiAvot', 'פרקי אבות'],
];
/**
 * The season pair (משיב הרוח / מוריד הטל, ותן טל ומטר / ותן ברכה) on an ordinary day is the same for
 * months. Like the boards in the market it is shown ONCE, short, in the bottom strip. It is called
 * out in full only when it starts or in its first 30 days (emphasis 'start' / 'reminder').
 */
const isRoutine = (i: DisplayItem): boolean => (i.id === 'geshem' || i.id === 'talUmatar') && i.emphasis === 'normal';
const SHORT: Record<string, string> = {'משיב הרוח ומוריד הגשם': 'משיב הרוח', 'ותן טל ומטר לברכה': 'ותן טל ומטר'};
const shortText = (t: string): string => SHORT[t] ?? t;

const ORD = ['', 'ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שביעי', 'שמיני'];

/** Hebrew numerals with geresh / gershayim (4 -> ד׳, 15 -> ט״ו). */
function heNum(n: number): string {
  const g = gematriya(n).replace(/['"׳״]/g, '');
  return g.length === 1 ? `${g}׳` : `${g.slice(0, -1)}״${g.slice(-1)}`;
}
/** Display form of hebcal's daily-learning strings: Hebrew numerals, no repeated titles. */
function learningText(key: string, raw: string): string {
  let s = raw.replace(/^דף יומי:\s*/, '');
  if (key === 'chofetzChaim') s = s.replace(/(\d+)\.(\d+)/, (_, a: string, b: string) => `כלל ${heNum(+a)} סעיף ${heNum(+b)}`);
  return s.replace(/\d+/g, d => heNum(+d)).replace(/:/g, ' ').replace(/-/g, '–');
}

const nextDay = (c: Civil): Civil => civilOfHd(new HDate(new Date(c.y, c.m - 1, c.d)).next());
const hdOf = (c: Civil): HDate => new HDate(new Date(c.y, c.m - 1, c.d, 12));

/**
 * On Friday a weekday prayer is not real when (a) it is at/after candle lighting, or (b) an erev-Shabbat
 * entry replaces it: same first word ("מנחה" is replaced by "מנחה וקבלת שבת"). One mincha on Friday.
 */
function prayersFor(c: DemoConfig, cfg: BoardConfig, civil: Civil): ResolvedPrayer[] {
  const list = resolvePrayerTimes(c.prayers, civil, cfg).filter(p => !isNaN(p.time.getTime()));
  const hd = hdOf(civil);
  if (hd.getDay() !== 5) return list;
  const candles = shabbatTimes(hd.next(), cfg).candleLighting;
  const first = (n: string): string => n.split(/\s+/)[0] ?? n;
  const replaced = new Set(list.filter(p => p.dayType === 'erevShabbat').map(p => first(p.name)));
  return list.filter(p => !isPlainWeekday(p.dayType) || ((!candles || p.time < candles) && !replaced.has(first(p.name))));
}

function zmanRows(cfg: BoardConfig, civil: Civil, keys: ZmanKey[], labels: Partial<Record<ZmanKey, string>>, now: Date, highlight: boolean): Row[] {
  const list = zmanimFor(civil, cfg, {keys, offsets: cfg.zmanimOffsets});
  const nextKey = highlight ? list.find(z => z.time > now)?.key : undefined;
  return keys.map(k => list.find(z => z.key === k)).filter(Boolean)
    .map(z => ({l: labels[z!.key] ?? ZMAN_LABEL[z!.key], v: zmanText(z!.key, z!.time, cfg.tzid), hi: z!.key === nextKey}));
}

/** Shabbat-mode window options from the settings (the same ones the board posts to the device server). */
export const holyOpts = (c: DemoConfig): {enterLeadMin: number; exitLagMin: number} => ({enterLeadMin: c.enterLeadMin ?? 30, exitLagMin: c.exitLagMin ?? 10});

function currentHolyWindow(now: Date, civilHd: HDate, cfg: BoardConfig, c: DemoConfig): HolyWindow | null {
  const ws = holyWindows(civilHd.add(-4), civilHd.add(4), cfg, holyOpts(c));
  return ws.find(w => w.enter <= now && now < w.exit) ?? null;
}

const shabbatItemIds = new Set(['alHanisim', 'yaalehVeyavo', 'hallel']);

function shabbatInfo(sat: HDate, c: DemoConfig, cfg: BoardConfig): ShabbatInfo {
  const r = shabbatReading(sat, cfg);
  const times = shabbatTimes(sat, cfg);
  const titles = shabbatTitles(sat, cfg);
  const mev = mevarchim(sat, cfg);
  const items = tefillahDisplay(sat, cfg).filter(i => shabbatItemIds.has(i.id)).map(i => i.text);
  const friday = civilOfHd(sat.prev());
  // from Friday only the erev-Shabbat entries (a Chanukah / Rosh Chodesh shacharit on Friday is not a Shabbat prayer)
  const fri = prayersFor(c, cfg, friday).filter(p => p.dayType === 'erevShabbat' || p.dayType === 'erevChag');
  const satPrayers = prayersFor(c, cfg, civilOfHd(sat));
  // candle lighting is a deadline (shown rounded down); the end of Shabbat a start (rounded up)
  const t = (d: Date | null | undefined): string => (d ? fmtTime(d, cfg.tzid) : '');
  const up = (d: Date | null | undefined): string => (d ? fmtTimeRounded(d, cfg.tzid, 'up') : '');
  const prayers: Row[] = [
    {l: 'הדלקת נרות', v: t(times.candleLighting)},
    ...fri.map(p => ({l: p.name, v: p.text})),
    ...satPrayers.map(p => ({l: p.name, v: p.text})),
    {l: 'צאת השבת', v: up(times.havdalahExact)},
  ].filter(x => x.v);
  // "parsha; second sefer; maftir" -> first part is the reading, the last one the maftir
  const parts = (r.torah ?? '').split(';').map(x => x.trim()).filter(Boolean);
  return {
    name: r.parsha ?? r.readingName ?? '',
    isParsha: !!r.parsha,
    titles: titles.join(' · '),
    candles: t(times.candleLighting), havdalah: up(times.havdalahExact), rt: up(times.havdalahRabbeinuTam),
    torah: parts[0] ? `קריאת התורה: ${parts[0]}` : '',
    maftir: parts.length > 1 ? `מפטיר: ${parts[parts.length - 1]}` : '',
    haftara: r.haftara ? `הפטרה: ${r.haftara}` : '',
    side: mev ? {title: 'ברכת החודש', main: mev.announcement, sub: mev.molad.traditional} : null,
    note: items.length ? `בשבת: ${items.join(' · ')}` : '',
    prayers,
  };
}

export function computeModel(now: Date, c: DemoConfig): BoardModel {
  const cfg = toBoardConfig(c);
  const city = cityOf(c);
  const ctx = dayContext(now, cfg);
  const civil = civilDateIn(now, cfg.tzid);
  const civilHd = ctx.civilHd;
  const hd = ctx.hebrewDate;
  const dow = civilHd.getDay();

  // ---- header
  const dayLabel = !ctx.afterSunset ? `יום ${DAYS_HE[dow]}`
    : dow === 6 ? 'מוצאי שבת קודש' : `ליל ${DAYS_HE[(dow + 1) % 7]}`;

  // ---- prayers: today's list; once the last one has passed, tomorrow's
  let pDay = civil;
  let todayList = prayersFor(c, cfg, civil);
  let prayersTitle = 'תפילות היום';
  if (!todayList.some(p => p.time > now)) {
    pDay = nextDay(civil);
    todayList = prayersFor(c, cfg, pDay);
    prayersTitle = 'תפילות מחר';
  }
  const nextP = todayList.find(p => p.time > now);
  const next = nextP ? {label: pDay === civil ? 'התפילה הבאה' : 'התפילה הבאה · מחר', text: `${nextP.name} ${nextP.text}`} : null;
  const todayPrayers = todayList.map(p => ({l: p.name, v: p.text, hi: p === nextP}));

  // ---- zmanim: today's; after nightfall, tomorrow's
  const tzeit = zmanimFor(civil, cfg, {keys: ['tzeit'], offsets: cfg.zmanimOffsets})[0]?.time;
  const zDay = tzeit && now > tzeit ? nextDay(civil) : civil;
  const zmanimTitle = zDay === civil ? 'זמני היום' : 'זמני מחר';
  const zmanimShort = zmanRows(cfg, zDay, SHORT_KEYS, SHORT_LABEL, now, true);
  const zmanimAll = zmanRows(cfg, zDay, ALL_KEYS, {}, now, true);

  // ---- Shabbat: the coming one; after it ends, next week's
  let sat = upcomingShabbat(civilHd);
  if (now > shabbatTimes(sat, cfg).havdalahExact) sat = sat.add(7);
  const shabbat = shabbatInfo(sat, c, cfg);

  // ---- tefillah (effective Hebrew date: after sunset it is already the next day's davening)
  const tefillah = tefillahDisplay(hd, cfg);
  const exceptions = tefillah.filter(i => !isRoutine(i));
  const todayItems: Row[] = tefillah.map(i => ({l: i.text, v: i.note ?? '', hi: i.emphasis !== 'normal'}));
  if (ctx.kiddushLevanaOpen) todayItems.push({l: 'קידוש לבנה', v: 'אפשר לקדש את הלבנה הלילה'});
  // the "בתפילה היום" screen rotates in only when there is more than the routine season pair
  const todayWorthAScreen = exceptions.length > 0 || ctx.kiddushLevanaOpen;

  // ---- Omer: at night tonight's count (effective date); by day, the count of the coming night
  const omerWord = c.omerWord ?? (c.nusach === 'ashkenaz' ? 'בעומר' : 'לעומר');
  const omerNight = ctx.afterSunset ? hd : hd.next();
  const om = omerFor(omerNight, omerWord);
  const omer = om ? {label: ctx.afterSunset ? 'ספירת העומר · הלילה' : 'ספירת העומר · הערב סופרים', day: om.day, word: omerWord, text: om.text, sefira: om.sefira} : null;

  // ---- Chanukah
  let chanukah: BoardModel['chanukah'] = null;
  if (ctx.candlesTonight || ctx.chanukahDay) {
    const n = ctx.candlesTonight;
    const extras = tefillah.filter(i => i.id === 'alHanisim' || i.id === 'hallel').map(i => i.text);
    let note = '';
    if (n && dow === 5) {
      const candles = shabbatTimes(civilHd.next(), cfg).candleLighting;
      note = `ערב שבת: מדליקים נרות חנוכה לפני הדלקת נרות שבת${candles ? ` (${fmtTime(candles, cfg.tzid)})` : ''}`;
    }
    chanukah = {
      lit: n ?? ctx.chanukahDay ?? 0,
      title: n ? `הערב: נר ${ORD[n]} של חנוכה` : `חנוכה · יום ${ORD[ctx.chanukahDay ?? 0]}`,
      note,
      sub: ctx.chanukahDay && extras.length ? `היום: ${extras.join(' · ')}` : '',
    };
  }

  // ---- learning (civil day)
  const L = learning(civilHd, cfg.il);
  const learningRows = LEARNING_LABEL.filter(([k]) => L[k]).map(([k, l]) => ({l, v: learningText(k, L[k]!)}));

  // ---- ribbon: tefillah exceptions of the day + daf yomi (kept short: it never wraps)
  // season pair once, short ("משיב הרוח · ותן טל ומטר"), then up to 2 other exceptions, then daf yomi
  const season = tefillah.filter(i => i.id === 'geshem' || i.id === 'talUmatar').map(i => shortText(i.text));
  const ribbon = [season.join(' · '), ...exceptions.filter(i => i.id !== 'geshem' && i.id !== 'talUmatar').map(i => i.text).slice(0, 2)].filter(Boolean);
  if (L.dafYomi) ribbon.push(`דף יומי: ${learningText('dafYomi', L.dafYomi)}`);

  // ---- classic one-page layout
  const reminders: string[] = [];
  for (const i of tefillah) {
    if ((i.id === 'geshem' || i.id === 'talUmatar') && i.emphasis !== 'normal') reminders.push(i.note ? `${i.text} · ${i.note}` : i.text);
    else if (!isRoutine(i) && i.id !== 'geshem' && i.id !== 'talUmatar') reminders.push(i.text);
  }
  if (om) reminders.unshift(`${ctx.afterSunset ? 'הלילה' : 'הערב סופרים'}: ${om.short}`);
  if (chanukah) reminders.unshift(chanukah.title);
  if (ctx.kiddushLevanaOpen) reminders.push('קידוש לבנה הלילה');
  // the season pair sits in the bottom strip, unless it is already called out in the reminders (start / first 30 days)
  const seasonCalledOut = tefillah.some(i => (i.id === 'geshem' || i.id === 'talUmatar') && i.emphasis !== 'normal');
  const classicRibbon = seasonCalledOut ? [] : [season.join(' · ')];
  if (L.dafYomi) classicRibbon.push(`הדף היומי: ${learningText('dafYomi', L.dafYomi)}`);
  if (shabbat.candles) classicRibbon.push(`${shabbat.name}: הדלקת נרות ${shabbat.candles} · צאת השבת ${shabbat.havdalah}`);
  const classic: ClassicInfo = {
    zmanim: zmanRows(cfg, zDay, CLASSIC_KEYS, CLASSIC_LABEL, now, true),
    reminders: [...new Set(reminders)].slice(0, 4),
    ribbon: classicRibbon.filter(Boolean),
    conduct: c.conduct, mazaltov: c.mazaltov, shiurim: c.shiurim, memorial: c.memorial ?? [],
  };

  // ---- rotating screens: only what is true and relevant now
  const screens: ScreenId[] = ['main', 'zmanim'];
  if (todayPrayers.length) screens.push('prayers');
  if (dow >= 4 || ctx.mevarchimWeek || shabbat.titles) screens.push('shabbat');
  if (todayWorthAScreen) screens.push('today');
  if (omer) screens.push('omer');
  if (chanukah) screens.push('chanukah');
  if (c.messages.length) screens.push('messages');
  if (c.memorial?.length) screens.push('memorial');
  if (learningRows.length) screens.push('learning');
  // "one page" (like a fixed board): only the main page, everything else lives in its boxes
  if (c.singlePage) screens.splice(1);

  // ---- holy window (Shabbat / Yom Tov mode)
  const w = currentHolyWindow(now, civilHd, cfg, c);
  const holy = w ? holyInfo(w, c, cfg) : null;

  return {
    now, cfg, ctx, timeText: fmtTime(now, cfg.tzid), dayLabel, dateText: hebDateText(hd), cityHe: city.he,
    next, prayersTitle, todayPrayers, shabbatPrayers: shabbat.prayers, zmanimTitle, zmanimShort, zmanimAll,
    profileNote: `הזמנים לפי ${PROFILE_SHORT[c.zmanimProfile]} · ${city.he}`, shabbat, tefillah, exceptions, todayItems, ribbon,
    omer, chanukah, learning: learningRows, messages: c.messages, screens, holy, classic,
  };
}

const dayWord = (d: HDate): string => (d.getDay() === 6 ? 'שבת' : `יום ${DAYS_HE[d.getDay()]}`);
/** "ראש השנה 5788" -> "ראש השנה" */
const chagName = (d: HDate, il: boolean): string =>
  chagEventsOn(d, il).map(e => stripNikud(e.render(hebcalLocale('he'))).replace(/\s*\d{4}\s*/g, ' ').trim())[0] ?? '';

/** Everything for the frozen Shabbat / Yom Tov screen. Computed once from the window, never from "now". */
function holyInfo(w: HolyWindow, c: DemoConfig, cfg: BoardConfig): HolyInfo {
  const t = (d: Date): string => fmtTime(d, cfg.tzid);
  const multi = w.days.length > 1;
  const sat = w.days.find(d => d.getDay() === 6);
  const s = sat ? shabbatInfo(sat, c, cfg) : null;
  // a holiday's reading differs per day, so only a weekly parsha is shown on the frozen screen
  const parsha = s && s.isParsha ? {name: s.name, torah: s.torah, haftara: s.haftara, maftir: s.maftir} : null;

  const prayers: Row[] = [];
  // the erev (Friday / Erev Yom Tov): its Shabbat/Yom Tov entries only (e.g. "מנחה וקבלת שבת")
  const erev = prayersFor(c, cfg, civilOfHd(w.days[0]!.prev())).filter(p => p.dayType === 'erevShabbat' || p.dayType === 'erevChag');
  for (const p of erev) prayers.push({l: p.name, v: p.text});
  for (const d of w.days) {
    for (const p of prayersFor(c, cfg, civilOfHd(d)).filter(p => !isPlainWeekday(p.dayType))) {
      prayers.push({l: (multi ? `${dayWord(d)}: ` : '') + p.name, v: p.text});
    }
  }

  // Per day: season changes that START that day (tal / geshem at Musaf), al hanisim, hallel; ya'aleh
  // veyavo only on a Shabbat that is Rosh Chodesh / Chol HaMoed (on Yom Tov it is part of the
  // festival Amidah itself, not a reminder).
  const notes: string[] = [];
  for (const d of w.days) {
    const chag = chagEventsOn(d, cfg.il).length > 0;
    const items = tefillahDisplay(d, cfg).filter(i => i.emphasis === 'start' || i.id === 'alHanisim' || i.id === 'hallel'
      || (i.id === 'yaalehVeyavo' && !chag));
    if (!items.length) continue;
    const txt = items.map(i => (i.emphasis === 'start' && i.note ? `${i.text}: ${i.note}` : i.text)).join(' · ');
    notes.push(multi ? `${dayWord(d)}: ${txt}` : txt);
  }

  const shabbatOnly = w.kind === 'shabbat';
  // the exit label follows the LAST day: Shabbat, Yom Tov, or Yom Tov that falls on Shabbat
  const last = w.days[w.days.length - 1]!;
  const lastShabbat = last.getDay() === 6;
  const lastChag = chagEventsOn(last, cfg.il).length > 0;
  const rows: Row[] = [
    {l: 'הדלקת נרות', v: t(w.start), hi: true},
    {l: lastShabbat && lastChag ? 'צאת השבת והחג' : lastShabbat ? 'צאת השבת' : 'צאת החג', v: fmtTimeRounded(w.end, cfg.tzid, 'up'), hi: true},
  ];
  if (s && shabbatOnly) rows.push({l: 'רבנו תם', v: s.rt});

  const chagDays = w.days.filter(d => chagEventsOn(d, cfg.il).length > 0);
  const name = chagDays.length ? chagName(chagDays[0]!, cfg.il) : '';
  const isRH = w.days.some(d => d.getMonth() === 7 && d.getDate() <= 2);
  const isYK = w.days.some(d => d.getMonth() === 7 && d.getDate() === 10);
  const greeting = isRH ? 'כתיבה וחתימה טובה' : isYK ? 'גמר חתימה טובה'
    : shabbatOnly ? 'שבת שלום' : w.kind === 'mixed' ? 'שבת שלום ומועדים לשמחה' : 'מועדים לשמחה';
  const title = shabbatOnly ? (s?.titles || 'שבת קודש')
    : parsha ? [name, 'שבת'].filter(Boolean).join(' · ')
      : w.kind === 'mixed' ? 'שבת ויום טוב' : 'יום טוב';
  return {
    window: w, title, datesText: w.days.map(d => hebDateText(d, {year: false})).join(' – '),
    rows, reading: parsha ?? (name ? {name, torah: '', haftara: '', maftir: ''} : null), prayers, notes,
    dayLabel: shabbatOnly ? 'שבת קודש' : isRH ? 'ראש השנה' : isYK ? 'יום הכיפורים' : 'יום טוב', greeting,
    caption: shabbatOnly ? 'מסך זה פועל אוטומטית, ללא מגע יד בשבת' : 'מסך זה פועל אוטומטית, ללא מגע יד בשבת ובחג',
  };
}
