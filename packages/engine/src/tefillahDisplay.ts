// What the board shows under "בתפילה היום". Rules: knowledge/18-display-rules.md
//  1. Only today's truth for THIS community (nusach, Israel/diaspora). Never both members of a
//     seasonal pair (משיב הרוח / מוריד הטל, טל ומטר / ברכה).
//  2. Exceptions only: "אין אומרים תחנון", never "אומרים תחנון".
//  3. Seasonal changes are emphasised on the day they start ("מתחילים") and reminded for the
//     first 30 days (SA OC 114:8-9: within 30 days of a change a doubt is resolved the strict way).
//  4. When unsure (minhag-dependent, unverified wording) show nothing.
import {HDate, months, flags, getHolidaysOnDate} from '@hebcal/core';
import type {BoardConfig} from './types';
import {tefillah} from './tefillah';

export type DisplayEmphasis = 'normal' | 'start' | 'reminder';
export interface DisplayItem {
  id: 'geshem' | 'talUmatar' | 'yaalehVeyavo' | 'alHanisim' | 'aneinu' | 'hallel' | 'tachanun' | 'ledavid' | 'avinuMalkeinu';
  text: string;
  note?: string;
  emphasis: DisplayEmphasis;
}

const REMINDER_DAYS = 30;
const sefardi = (cfg: BoardConfig): boolean => cfg.nusach === 'sefard' || cfg.nusach === 'edot' || cfg.nusach === 'teiman';
/** communities whose standard siddur has the item (others: not shown until verified) */
const ashkenazLike = (cfg: BoardConfig): boolean => !cfg.nusach || cfg.nusach === 'ashkenaz' || cfg.nusach === 'chabad';

/** First Hebrew day of ותן טל ומטר (its Maariv opens the period). Israel 7 Cheshvan; diaspora Dec 5/6 (1900-2099). */
export function talUmatarStart(hyear: number, il: boolean): HDate {
  if (il) return new HDate(7, months.CHESHVAN, hyear);
  const gy = new HDate(1, months.TISHREI, hyear).greg().getFullYear();
  const nextLeap = ((gy + 1) % 4 === 0 && (gy + 1) % 100 !== 0) || (gy + 1) % 400 === 0;
  // Maariv on the evening of Dec 4 (Dec 5 before a civil leap year) = Hebrew day of Dec 5 (Dec 6)
  return new HDate(new Date(gy, 11, nextLeap ? 6 : 5, 12));
}

function withinDays(hd: HDate, start: HDate, days: number): boolean {
  const d = hd.deltaDays(start);
  return d >= 1 && d <= days;
}

export function tefillahDisplay(hd: HDate, cfg: BoardConfig): DisplayItem[] {
  const t = tefillah(hd, cfg);
  const y = hd.getFullYear();
  const items: DisplayItem[] = [];
  const ashkenazDiaspora = cfg.nusach === 'ashkenaz' && !cfg.il;

  // --- Gevurot: משיב הרוח / מוריד הטל (exactly one, or none for Ashkenaz in the diaspora in summer)
  const geshemStart = new HDate(22, months.TISHREI, y);
  const talStart = new HDate(15, months.NISAN, y);
  const inGeshem = t.mashivHaruach.startsWith('משיב');
  if (hd.isSameDate(geshemStart)) {
    items.push({id: 'geshem', text: 'משיב הרוח ומוריד הגשם', emphasis: 'start',
      note: ashkenazDiaspora ? 'במוסף מתחילים לומר' : 'במוסף מתחילים לומר (בשחרית עדיין מוריד הטל)'});
  } else if (hd.isSameDate(talStart)) {
    items.push(ashkenazDiaspora
      ? {id: 'geshem', text: 'מפסיקים לומר משיב הרוח', note: 'מתפילת מוסף', emphasis: 'start'}
      : {id: 'geshem', text: 'מוריד הטל', note: 'במוסף מתחילים לומר (בשחרית עדיין משיב הרוח)', emphasis: 'start'});
  } else if (inGeshem) {
    const remind = withinDays(hd, geshemStart, REMINDER_DAYS);
    items.push({id: 'geshem', text: 'משיב הרוח ומוריד הגשם', emphasis: remind ? 'reminder' : 'normal', ...(remind ? {note: 'שימו לב: 30 הימים הראשונים'} : {})});
  } else if (!ashkenazDiaspora) {
    const remind = withinDays(hd, talStart, REMINDER_DAYS);
    items.push({id: 'geshem', text: 'מוריד הטל', emphasis: remind ? 'reminder' : 'normal', ...(remind ? {note: 'שימו לב: 30 הימים הראשונים'} : {})});
  } else if (withinDays(hd, talStart, REMINDER_DAYS)) {
    items.push({id: 'geshem', text: 'אין אומרים משיב הרוח', note: 'שימו לב: 30 הימים הראשונים', emphasis: 'reminder'});
  }

  // --- Birkat HaShanim: exactly one wording, by nusach
  const winterText = sefardi(cfg) ? 'ברך עלינו (ותן טל ומטר לברכה)' : 'ותן טל ומטר לברכה';
  const summerText = sefardi(cfg) ? 'ברכנו' : 'ותן ברכה';
  // the period always starts in the autumn of the SAME Hebrew year (Tishrei y .. Elul y)
  const tStart = talUmatarStart(y, cfg.il);
  const stopDay = new HDate(16, months.NISAN, y); // first weekday Amidah after Erev Pesach is Chol HaMoed
  // No weekday Amidah on Shabbat / Yom Tov: the Birkat HaShanim item is noise there (except a start note).
  const noAmidah = (d: HDate): boolean => d.getDay() === 6 || (getHolidaysOnDate(d, cfg.il) ?? []).some(e => e.getFlags() & flags.CHAG);
  const noWeekdayAmidah = noAmidah(hd);
  // The first time it is actually SAID is the first weekday Amidah from tStart on. If tStart is
  // Shabbat (7 Cheshvan 5787!), Friday-night Maariv is a Shabbat Amidah: it starts Motzaei Shabbat.
  let effStart = tStart;
  while (noAmidah(effStart)) effStart = effStart.next();
  const eve = effStart.prev();                  // the Hebrew day whose evening Maariv starts it
  const announceShabbat = eve.getDay() === 6;   // start is on Motzaei Shabbat
  // announce on the day whose evening starts it ("הערב"); if that day is Shabbat (board frozen),
  // also announce on Friday, worded "במוצאי שבת"
  const announceDays = announceShabbat ? [eve.prev(), eve] : [eve];
  const isAnnounceDay = announceDays.some(d => d.isSameDate(hd));
  if (isAnnounceDay) {
    const when = announceShabbat ? 'במוצאי שבת בערבית' : 'הערב בערבית';
    items.push({id: 'talUmatar', ...(noWeekdayAmidah ? {text: winterText} : {text: summerText}),
      note: `${when} מתחילים לומר ${winterText}`, emphasis: 'start'});
  } else if (hd.isSameDate(effStart)) {
    items.push({id: 'talUmatar', text: winterText, note: 'מתחילים לומר מתפילת ערבית', emphasis: 'start'});
  } else if (noWeekdayAmidah) {
    // nothing
  } else if (t.talUmatar) {
    const remind = withinDays(hd, effStart, REMINDER_DAYS - 1);
    items.push({id: 'talUmatar', text: winterText, emphasis: remind ? 'reminder' : 'normal', ...(remind ? {note: 'שימו לב: 30 הימים הראשונים'} : {})});
  } else {
    const remind = hd.deltaDays(stopDay) >= 0 && hd.deltaDays(stopDay) < REMINDER_DAYS && hd.getMonth() <= months.IYYAR;
    items.push({id: 'talUmatar', text: summerText, emphasis: remind ? 'reminder' : 'normal', ...(remind ? {note: 'שימו לב: 30 הימים הראשונים'} : {})});
  }

  // --- daily additions (only when they apply)
  // Yom Kippur is a fast: no Birkat HaMazon (the insertion is only in the Amidah)
  const yk = hd.getMonth() === months.TISHREI && hd.getDate() === 10;
  if (t.yaalehVeyavo) items.push({id: 'yaalehVeyavo', text: 'יעלה ויבוא', note: yk ? 'בתפילה' : 'בתפילה ובברכת המזון', emphasis: 'normal'});
  if (t.alHanisim) items.push({id: 'alHanisim', text: 'על הניסים', note: 'בתפילה ובברכת המזון', emphasis: 'normal'});
  if (t.aneinu) items.push({id: 'aneinu', text: 'עננו', emphasis: 'normal'});
  if (t.hallel) items.push({id: 'hallel', text: t.hallel, emphasis: 'normal'});

  // --- Tachanun: exceptions only. Never on Shabbat (never said there anyway).
  if (hd.getDay() !== 6) {
    const {shacharit, mincha, allCongregations} = t.tachanun;
    if (!allCongregations && (shacharit || mincha)) {
      if (cfg.tachanunMinhagDays === 'skip') items.push({id: 'tachanun', text: 'אין אומרים תחנון', note: 'לפי מנהג הקהילה', emphasis: 'normal'});
    } else if (!shacharit && !mincha) {
      items.push({id: 'tachanun', text: 'אין אומרים תחנון', emphasis: 'normal'});
    } else if (shacharit && !mincha && hd.getDay() !== 5) {
      // (Friday mincha has no Tachanun anyway: not an exception worth showing)
      items.push({id: 'tachanun', text: 'במנחה אין אומרים תחנון', emphasis: 'normal'});
    }
  }

  // --- Elul / Aseret Yemei Teshuva (Ashkenaz & Chabad siddur; others when verified)
  if (ashkenazLike(cfg)) {
    const m = hd.getMonth(), d = hd.getDate();
    if ((m === months.ELUL) || (m === months.TISHREI && d <= 21)) {
      items.push({id: 'ledavid', text: 'לדוד ה׳ אורי', emphasis: m === months.ELUL && d === 1 ? 'start' : 'normal'});
    }
    if (m === months.TISHREI && d >= 3 && d <= 8 && hd.getDay() !== 6) {
      items.push({id: 'avinuMalkeinu', text: 'אבינו מלכנו', ...(hd.getDay() === 5 ? {note: 'לא במנחה של ערב שבת'} : {}), emphasis: 'normal'});
    }
  }
  return items;
}
