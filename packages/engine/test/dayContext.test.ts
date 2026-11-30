import {describe, expect, test} from 'vitest';
import {HDate, months, flags, getHolidaysOnDate} from '@hebcal/core';
import * as E from '../src/index.ts';
import type {BoardConfig} from '../src/index.ts';

const JLM: BoardConfig = {latitude: 31.778, longitude: 35.2354, tzid: 'Asia/Jerusalem', il: true, nusach: 'ashkenaz', candleLightingMins: 40, walledCity: true};
const TLV: BoardConfig = {latitude: 32.0809, longitude: 34.7806, tzid: 'Asia/Jerusalem', il: true, nusach: 'sefard'};
const NYC: BoardConfig = {latitude: 40.7128, longitude: -74.006, tzid: 'America/New_York', il: false, nusach: 'ashkenaz'};

const at = (y: number, m: number, d: number, h: number, mi: number, cfg: BoardConfig): Date => E.zonedTime({y, m, d}, h, mi, cfg.tzid);
const ctx = (y: number, m: number, d: number, h: number, mi: number, cfg: BoardConfig) => E.dayContext(at(y, m, d, h, mi, cfg), cfg);
const atHd = (hd: HDate, h: number, mi: number, cfg: BoardConfig): Date => E.zonedTime(E.civilOfHd(hd), h, mi, cfg.tzid);

describe('dayContext: golden', () => {
  test('Erev Shabbat and Shabbat in effect (Jerusalem, 40 min, 4-5.12.2026)', () => {
    const fri = ctx(2026, 12, 4, 12, 0, JLM);
    expect(fri.erevShabbat).toBe(true);
    expect(fri.holyKind).toBe('none');
    const sunset = E.zmanOn({y: 2026, m: 12, d: 4}, JLM, 'sunset')!;
    const afterCandles = E.dayContext(new Date(sunset.getTime() - 20 * 60000), JLM); // 20 min before sunset
    expect(afterCandles.holyKind).toBe('shabbat');
    expect(afterCandles.erevShabbat).toBe(true); // still before sunset
    expect(afterCandles.holyWindow!.label).toBe('שבת');
    const night = E.dayContext(new Date(sunset.getTime() + 5 * 60000), JLM);
    expect(night.erevShabbat).toBe(false);
    expect(night.holyKind).toBe('shabbat');
    expect(ctx(2026, 12, 5, 12, 0, JLM).holyKind).toBe('shabbat');
    expect(ctx(2026, 12, 5, 21, 0, JLM).holyKind).toBe('none');
  });

  test('Rosh Hashana on Shabbat (5787) -> yomtov; erevChag the day before until sunset', () => {
    expect(ctx(2026, 9, 12, 12, 0, TLV).holyKind).toBe('yomtov');
    const erev = ctx(2026, 9, 11, 12, 0, TLV);
    expect(erev.erevChag).toBe(true);
    expect(erev.erevShabbat).toBe(true);
    expect(ctx(2026, 9, 11, 21, 0, TLV).erevChag).toBe(false);
    expect(ctx(2026, 9, 11, 21, 0, TLV).holyKind).toBe('yomtov');
    // RH day 1 is not "erev chag" for day 2
    expect(ctx(2026, 9, 12, 12, 0, TLV).erevChag).toBe(false);
  });

  test('Chanukah 5787 (NYC): candles tonight on 24 Kislev, chanukah from that evening', () => {
    const day = ctx(2026, 12, 4, 12, 0, NYC);
    expect(day.chanukah).toBe(false);
    expect(day.candlesTonight).toBe(1);
    const night = ctx(2026, 12, 4, 19, 0, NYC);
    expect(night.chanukah).toBe(true);
    expect(night.chanukahDay).toBe(1);
  });

  test('Omer is evening-aware', () => {
    const c = ctx(2027, 4, 23, 19, 30, JLM);
    expect(c.omerActive).toBe(true);
    expect(c.omerDay).toBe(2);
    expect(ctx(2027, 4, 22, 12, 0, JLM).omerActive).toBe(false); // 15 Nisan daytime
  });

  test('Shabbat Mevarchim Tevet 5787: the whole week Sun 29.11 .. Shabbat 5.12.2026', () => {
    for (let d = 29; d <= 30; d++) expect(ctx(2026, 11, d, 12, 0, JLM).mevarchimWeek).toBe(true);
    for (let d = 1; d <= 5; d++) expect(ctx(2026, 12, d, 12, 0, JLM).mevarchimWeek).toBe(true);
    expect(ctx(2026, 12, 5, 12, 0, JLM).mevarchimMonth).toBe('טבת');
    expect(ctx(2026, 11, 28, 12, 0, JLM).mevarchimWeek).toBe(false);
    expect(ctx(2026, 12, 6, 12, 0, JLM).mevarchimWeek).toBe(false);
  });

  test('Kiddush Levana Kislev 5787 (knowledge/06: 3 days 12.11 22:06, 7 days 16.11 22:06, Maharil 24.11 16:28)', () => {
    const kl = E.kiddushLevana(new HDate(5, months.KISLEV, 5787));
    const hm = (d: Date) => new Intl.DateTimeFormat('en-GB', {timeZone: 'Asia/Jerusalem', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).format(d);
    expect(hm(kl.from3)).toBe('12/11, 22:06');
    expect(hm(kl.from7)).toBe('16/11, 22:06');
    expect(hm(kl.untilMaharil)).toBe('24/11, 16:28');
    expect(ctx(2026, 11, 12, 21, 0, JLM).kiddushLevanaOpen).toBe(false);
    expect(ctx(2026, 11, 12, 22, 30, JLM).kiddushLevanaOpen).toBe(true);
    expect(ctx(2026, 11, 13, 12, 0, JLM).kiddushLevanaOpen).toBe(false); // daytime
    expect(ctx(2026, 11, 24, 5, 0, JLM).kiddushLevanaOpen).toBe(true);   // before dawn, before the end
    expect(ctx(2026, 11, 24, 17, 30, JLM).kiddushLevanaOpen).toBe(false); // after the Maharil end
    const seven = {...JLM, kiddushLevanaDays: 7 as const};
    expect(ctx(2026, 11, 14, 21, 0, seven).kiddushLevanaOpen).toBe(false);
    expect(ctx(2026, 11, 16, 22, 30, seven).kiddushLevanaOpen).toBe(true);
  });

  test('17 Tammuz 5787: minor fast from the morning, eve before it; Bein HaMetzarim from that evening', () => {
    const fast = new HDate(17, months.TAMUZ, 5787);
    expect(fast.getDay()).not.toBe(6);
    const eveNoon = E.dayContext(atHd(fast.prev(), 12, 0, TLV), TLV);
    expect(eveNoon.fastEve).toBe(true);
    expect(eveNoon.fast).toBe(false);
    expect(eveNoon.beinHametzarim).toBe(false);
    const eveNight = E.dayContext(atHd(fast.prev(), 21, 0, TLV), TLV);
    expect(eveNight.fast).toBe(false); // a minor fast starts at dawn
    expect(eveNight.fastEve).toBe(true);
    expect(eveNight.beinHametzarim).toBe(true);
    const day = E.dayContext(atHd(fast, 12, 0, TLV), TLV);
    expect(day.fast).toBe(true);
    expect(day.fastName).toContain('תמוז');
    expect(day.tishaBav).toBe(false);
    const after = E.dayContext(atHd(fast, 23, 0, TLV), TLV);
    expect(after.fast).toBe(false);
  });

  test("Tish'a B'Av starts at sunset; postponed to 10 Av when 9 Av is Shabbat (5789)", () => {
    const tb = E.tishaBavDay(5787);
    expect(tb.getDate()).toBe(9);
    const eve = E.dayContext(atHd(tb.prev(), 12, 0, TLV), TLV);
    expect(eve.fastEve).toBe(true);
    expect(eve.fast).toBe(false);
    const night = E.dayContext(atHd(tb.prev(), 21, 0, TLV), TLV);
    expect(night.fast).toBe(true);
    expect(night.tishaBav).toBe(true);
    expect(night.fastEve).toBe(false);
    expect(E.dayContext(atHd(tb.next(), 12, 0, TLV), TLV).beinHametzarim).toBe(false);

    const tb89 = E.tishaBavDay(5789);
    expect(tb89.getDate()).toBe(10);
    const shabbat9 = E.dayContext(atHd(tb89.prev(), 12, 0, TLV), TLV);
    expect(shabbat9.tishaBav).toBe(false);
    expect(shabbat9.holyKind).toBe('shabbat');
    expect(shabbat9.beinHametzarim).toBe(true);
    expect(E.dayContext(atHd(tb89, 12, 0, TLV), TLV).tishaBav).toBe(true);
    expect(E.dayContext(atHd(tb89, 12, 0, TLV), TLV).beinHametzarim).toBe(true);
  });

  test("Yom Kippur Katan, BeHaB and Ta'anit Bechorot are not public fasts", () => {
    for (const hd of [new HDate(29, months.CHESHVAN, 5787), new HDate(8, months.CHESHVAN, 5787), new HDate(14, months.NISAN, 5787)]) {
      expect(E.dayContext(atHd(hd, 12, 0, TLV), TLV).fast, hd.toString()).toBe(false);
      expect(E.publicFastOn(hd, true)).toBeNull();
    }
  });
});

describe('dayContext: invariants 5783-5790 (noon samples), Israel and Diaspora', () => {
  for (const cfg of [TLV, NYC]) {
    test(cfg.il ? 'Israel' : 'Diaspora', () => {
      for (let y = 5783; y <= 5790; y++) {
        const n = {omer: 0, chanukah: 0, tb: 0, fast: 0, fastEve: 0, bein: 0, mevShabbat: 0};
        let d = new HDate(1, months.TISHREI, y);
        let weekFlag: boolean | null = null;
        for (let i = 0; i < HDate.daysInYear(y); i++, d = d.next()) {
          const c = E.dayContext(atHd(d, 12, 0, cfg), cfg);
          expect(c.civilHd.isSameDate(d)).toBe(true);
          expect(c.hebrewDate.isSameDate(d)).toBe(true);
          expect(c.holyKind !== 'none', d.toString()).toBe(E.isMelachaDay(d, cfg.il));
          expect(c.holyKind === 'yomtov', d.toString()).toBe(E.chagEventsOn(d, cfg.il).length > 0);
          expect(c.erevShabbat).toBe(d.getDay() === 5);
          const hol = getHolidaysOnDate(d, cfg.il) ?? [];
          expect(c.roshChodesh).toBe(hol.some(e => e.getFlags() & flags.ROSH_CHODESH));
          if (c.omerActive) n.omer++;
          if (c.chanukah) n.chanukah++;
          if (c.tishaBav) n.tb++;
          if (c.fast) n.fast++;
          if (c.fastEve) n.fastEve++;
          if (c.beinHametzarim) n.bein++;
          // mevarchimWeek is constant Sunday..Shabbat
          if (d.getDay() === 0) weekFlag = c.mevarchimWeek;
          else if (weekFlag !== null) expect(c.mevarchimWeek).toBe(weekFlag);
          if (d.getDay() === 6 && c.mevarchimWeek) n.mevShabbat++;
        }
        const tbNidche = new HDate(9, months.AV, y).getDay() === 6;
        expect(n, `${y}`).toEqual({
          omer: 49, chanukah: 8, tb: 1,
          fast: 6, fastEve: 6, // Gedaliah, Yom Kippur, 10 Tevet, Esther, 17 Tammuz, 9 Av
          bein: tbNidche ? 23 : 22, // 17 Tammuz .. 9 Av (10 Av when postponed)
          mevShabbat: HDate.monthsInYear(y) - 1, // every month but Tishrei
        });
      }
    });
  }
});
