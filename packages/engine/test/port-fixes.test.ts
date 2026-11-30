// Tests for the small deliberate changes made while porting, and source rules for src/.
import {afterEach, describe, expect, test} from 'vitest';
import {readFileSync, readdirSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {HDate, months} from '@hebcal/core';
import * as E from '../src/index.ts';
import type {BoardConfig} from '../src/index.ts';

const SRC = fileURLToPath(new URL('../src/', import.meta.url));
const srcFiles = readdirSync(SRC).filter(f => f.endsWith('.ts'));
// strip comments so documentation may mention forbidden things
const code = (f: string): string => readFileSync(join(SRC, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"])\/\/.*$/gm, '$1');

describe('hdOfCivil builds the Date at local noon (DST-proof)', () => {
  const origTz = process.env.TZ;
  afterEach(() => { if (origTz === undefined) delete process.env.TZ; else process.env.TZ = origTz; });

  test('the Date handed to HDate is at 12:00 local', () => {
    const hd = E.hdOfCivil({y: 2027, m: 3, d: 26});
    expect([hd.greg().getFullYear(), hd.greg().getMonth() + 1]).toEqual([2027, 3]);
    expect(hd.greg().getDate()).toBe(26);
  });

  // Zones whose DST jump happens AT local midnight. The process zone is what HDate reads.
  for (const tz of ['America/Santiago', 'Asia/Beirut', 'America/Havana', 'Asia/Tehran', 'UTC', 'Pacific/Kiritimati', 'Pacific/Pago_Pago']) {
    test(`same Hebrew date for every civil day 2020-2030 with process TZ=${tz}`, () => {
      process.env.TZ = tz;
      const probe = new Date(Date.UTC(2024, 6, 1, 12));
      expect(0 - probe.getTimezoneOffset() + 0, 'process TZ really changed').toBe(E.tzOffsetMinutes(probe, tz));
      const ref = new HDate(1, months.TISHREI, 5780); // 30 Sep 2019
      let abs = ref.abs();
      for (let t = Date.UTC(2019, 8, 30); t < Date.UTC(2031, 0, 1); t += 86400000, abs++) {
        const g = new Date(t);
        const hd = E.hdOfCivil({y: g.getUTCFullYear(), m: g.getUTCMonth() + 1, d: g.getUTCDate()});
        if (hd.abs() !== abs) throw new Error(`${tz} ${g.toISOString().slice(0, 10)}: ${hd} abs ${hd.abs()} != ${abs}`);
      }
    });
  }
});

describe('chanukahDay (dead ternary removed)', () => {
  test('25 Kislev..2/3 Tevet, both Kislev lengths', () => {
    for (let y = 5770; y <= 5810; y++) {
      const start = new HDate(25, months.KISLEV, y);
      expect(E.chanukahDay(start.prev())).toBeNull();
      for (let i = 0; i < 8; i++) expect(E.chanukahDay(start.add(i))).toBe(i + 1);
      expect(E.chanukahDay(start.add(8))).toBeNull();
      // day 8 is 2 Tevet (short Kislev) or 3 Tevet (full Kislev)
      const d8 = start.add(7);
      expect(d8.getMonth()).toBe(months.TEVET);
      expect(d8.getDate()).toBe(HDate.shortKislev(y) ? 3 : 2);
    }
    expect(E.chanukahDay(new HDate(25, months.NISAN, 5787))).toBeNull();
    expect(E.chanukahDay(new HDate(1, months.TEVET, 5787))).not.toBeNull();
    expect(E.chanukahCandlesTonight(new HDate(24, months.KISLEV, 5787))).toBe(1);
    expect(E.chanukahCandlesTonight(new HDate(2, months.TEVET, 5787))).toBe(HDate.shortKislev(5787) ? 8 : null);
  });
});

describe('src/ rules', () => {
  test('no clock reads: no Date.now(), argument-less new Date(), performance.now()', () => {
    for (const f of srcFiles) {
      const c = code(f);
      expect(c, f).not.toMatch(/Date\.now\s*\(/);
      expect(c, f).not.toMatch(/new\s+Date\s*\(\s*\)/);
      expect(c, f).not.toMatch(/new\s+Date\s*(?!\()/); // `new Date` without parentheses
      expect(c, f).not.toMatch(/performance\.now/);
    }
  });
  test('no Node APIs, no top-level await, nothing newer than Chromium 90', () => {
    for (const f of srcFiles) {
      const c = code(f);
      expect(c, f).not.toMatch(/from\s+['"]node:/);
      expect(c, f).not.toMatch(/\brequire\s*\(/);
      expect(c, f).not.toMatch(/\bprocess\./);
      expect(c, f).not.toMatch(/\bBuffer\b/);
      expect(c, f).not.toMatch(/\bawait\b/);
      // Chrome 92+: Array/String .at(); 93: Object.hasOwn; 95: 'longOffset'; 97: findLast; 98: structuredClone(); 110: toSorted
      expect(c, f).not.toMatch(/\.at\(/);
      expect(c, f).not.toMatch(/Object\.hasOwn|findLast|structuredClone\s*\(|longOffset|toSorted/);
    }
  });
  test('polyfills is the first import of every module that loads @hebcal/leyning or @hebcal/learning, and of index', () => {
    for (const f of srcFiles) {
      const c = code(f);
      if (f !== 'index.ts' && !/from\s+'@hebcal\/(leyning|learning)'|import\s+'@hebcal\/(leyning|learning)'/.test(c)) continue;
      const firstImport = /^\s*import\s[^;]*;/m.exec(c)?.[0] ?? '';
      expect(firstImport, f).toMatch(/import\s+'\.\/polyfills'/);
    }
  });
});

describe('locale option', () => {
  const JLM: BoardConfig = {latitude: 31.778, longitude: 35.2354, tzid: 'Asia/Jerusalem', il: true, nusach: 'ashkenaz', candleLightingMins: 40, walledCity: true};
  const now = E.zonedTime({y: 2026, m: 11, d: 29}, 12, 0, 'Asia/Jerusalem');

  test("'he' is the default and identical to no locale", () => {
    expect(JSON.stringify(E.boardData(now, {...JLM, locale: 'he'}))).toBe(JSON.stringify(E.boardData(now, JLM)));
  });
  test("'en' renders names in English and keeps times/flags identical", () => {
    const he = E.boardData(now, JLM), en = E.boardData(now, {...JLM, locale: 'en'});
    expect(en.weekday).toBe('Sunday');
    expect(en.hebrewDate).toBe('19th of Kislev, 5787');
    expect(en.shabbat.mevarchim!.announcement).toBe('Rosh Chodesh Tevet will be on Thursday and Friday');
    expect(en.shabbat.mevarchim!.molad.short).toBe('Wednesday 11:11 and 4 chalakim');
    expect(en.zmanim[0]!.label).toBe('Dawn (Alot HaShachar)');
    expect(he.zmanim[0]!.label).toBeUndefined();
    expect(en.shabbat.parsha).toMatch(/^Parashat /);
    expect(en.zmanim.map(z => z.text)).toEqual(he.zmanim.map(z => z.text));
    expect(en.tefillah).toEqual(he.tefillah); // liturgical text stays Hebrew
    expect(en.shabbat.candleLighting).toEqual(he.shabbat.candleLighting);
    const omer = E.omerFor(new HDate(16, months.NISAN, 5787), 'לעומר', 'en')!;
    expect(omer.day).toBe(1);
    expect(omer.text).toMatch(/Omer/);
  });
});

describe('time helpers', () => {
  test('zonedTime: gap resolves forward, ambiguous resolves to the earlier instant', () => {
    // Israel DST starts Friday 26.3.2027 02:00 -> 03:00
    const gap = E.zonedTime({y: 2027, m: 3, d: 26}, 2, 30, 'Asia/Jerusalem');
    expect(E.fmtTime(gap, 'Asia/Jerusalem')).toBe('03:30');
    // NY DST ends Sunday 7.11.2027 02:00 -> 01:00; 01:30 happens twice
    const amb = E.zonedTime({y: 2027, m: 11, d: 7}, 1, 30, 'America/New_York');
    expect(amb.toISOString()).toBe('2027-11-07T05:30:00.000Z'); // EDT (UTC-4)
  });
  test('tzOffsetMinutes', () => {
    expect(E.tzOffsetMinutes(new Date('2027-01-15T12:00Z'), 'Asia/Jerusalem')).toBe(120);
    expect(E.tzOffsetMinutes(new Date('2027-07-15T12:00Z'), 'Asia/Jerusalem')).toBe(180);
    expect(E.tzOffsetMinutes(new Date('2027-07-15T12:00Z'), 'America/New_York')).toBe(-240);
    expect(E.tzOffsetMinutes(new Date('2027-07-15T12:00Z'), 'Asia/Kathmandu')).toBe(345);
  });
});
