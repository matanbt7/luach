import {HDate, flags, getHolidaysOnDate, hallel as hcHallel, months, tachanun as hcTachanun} from '@hebcal/core';
import type {BoardConfig} from './types';
import {chanukahDay} from './chanukah';

export interface TefillahInfo {
  mashivHaruach: string;
  mashivHaruachNote: string | null;
  talUmatar: boolean;
  talUmatarText: string;
  yaalehVeyavo: boolean;
  alHanisim: boolean;
  aneinu: boolean;
  hallel: 'הלל שלם' | 'חצי הלל' | null;
  tachanun: {shacharit: boolean; mincha: boolean; allCongregations: boolean};
  minhagDependent: boolean;
}

/**
 * What changes in today's tefillah. Uses the EFFECTIVE Hebrew date (after sunset = next day).
 * Sources: SA OC 114 (rain), 117 (tal umatar), 422/490 (yaaleh veyavo), 682/693 (al hanisim),
 * 565-566 (aneinu); hebcal tachanun()/hallel() for those.
 * The texts are liturgical and stay in Hebrew in every locale.
 */
export function tefillah(hd: HDate, cfg: BoardConfig): TefillahInfo {
  const il = cfg.il;
  const y = hd.getFullYear();
  const evs = getHolidaysOnDate(hd, il) ?? [];
  const has = (f: number): boolean => evs.some(e => e.getFlags() & f);
  const desc = evs.map(e => e.getDesc());

  // משיב הרוח ומוריד הגשם: Musaf Shmini Atzeret (22 Tishrei) .. Musaf 1st day Pesach (15 Nisan)
  const rainStart = new HDate(22, months.TISHREI, y);
  const rainEnd = new HDate(15, months.NISAN, y);
  const inRain = hd.getMonth() >= 7 ? hd.deltaDays(rainStart) >= 0 : hd.deltaDays(rainEnd) <= 0;
  const geshem = inRain ? 'משיב הרוח ומוריד הגשם' : (cfg.nusach === 'ashkenaz' && !il ? '(אין אומרים)' : 'מוריד הטל');
  let geshemNote: string | null = null;
  if (hd.isSameDate(rainStart)) geshemNote = 'מתחילים במוסף';
  if (hd.isSameDate(rainEnd)) geshemNote = 'מפסיקים במוסף';

  // ותן טל ומטר. Israel: from Maariv of 7 Cheshvan. Diaspora: Maariv of Dec 4, or Dec 5 when the
  // next civil year is a leap year (rule valid 1900-2099). Until Mincha of Erev Pesach.
  const talEnd = new HDate(14, months.NISAN, y);
  let talStart: HDate;
  if (il) talStart = new HDate(7, months.CHESHVAN, y);
  else {
    // civil year in which this Hebrew year's autumn falls (NOT hd's civil year: Tevet-Adar are in January-March)
    const gy = new HDate(1, months.TISHREI, y).greg().getFullYear();
    const nextLeap = ((gy + 1) % 4 === 0 && (gy + 1) % 100 !== 0) || (gy + 1) % 400 === 0;
    // Maariv on civil Dec 4 evening = Hebrew day of civil Dec 5 (Date at noon: DST-proof)
    talStart = new HDate(new Date(gy, 11, nextLeap ? 6 : 5, 12));
  }
  const inTal = hd.getMonth() >= 7 ? hd.deltaDays(talStart) >= 0 : hd.deltaDays(talEnd) <= 0;

  const roshChodesh = has(flags.ROSH_CHODESH);
  const cholHamoed = has(flags.CHOL_HAMOED);
  const yomTov = has(flags.CHAG);
  // NOT desc.startsWith('Chanukah'): hebcal puts "Chanukah: 1 Candle" on 24 Kislev (the evening
  // of the first lighting), which would wrongly say Al HaNissim on the daytime of 24 Kislev.
  const chanukah = chanukahDay(hd) != null;
  const purim = cfg.walledCity
    ? desc.includes('Shushan Purim') || (desc.includes('Purim Meshulash') && hd.getDay() === 6)
    : desc.includes('Purim');
  // Public fasts only. hebcal also flags MINOR_FAST on Ta'anit Bechorot, Yom Kippur Katan and
  // BeHaB: private/customary fasts with no public Aneinu on the shul board (bug found 30.11.2026).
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
    minhagDependent: modernMinhag || (!tach.allCongs && (tach.shacharit || tach.mincha)),
  };
}
