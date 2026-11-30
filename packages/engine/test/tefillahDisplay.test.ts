// Display rules (knowledge/18-display-rules.md): only today's truth, never both of a seasonal pair,
// exceptions only, transitions emphasised, 30-day reminders.
import {test} from 'vitest';
import assert from 'node:assert/strict';
import {HDate, months} from '@hebcal/core';
import {tefillahDisplay} from '../src/index';
import type {BoardConfig} from '../src/index';

const IL_ASH: BoardConfig = {latitude: 32.175, longitude: 34.907, tzid: 'Asia/Jerusalem', il: true, nusach: 'ashkenaz'};
const IL_SEF: BoardConfig = {...IL_ASH, nusach: 'sefard'};
const DIA_ASH: BoardConfig = {latitude: 40.7128, longitude: -74.006, tzid: 'America/New_York', il: false, nusach: 'ashkenaz'};
const DIA_SEF: BoardConfig = {...DIA_ASH, nusach: 'sefard'};
const texts = (hd: HDate, cfg: BoardConfig) => tefillahDisplay(hd, cfg);
const byId = (hd: HDate, cfg: BoardConfig, id: string) => texts(hd, cfg).find(i => i.id === id);

test('invariants 5770-5810: never both of a pair, no "אומרים תחנון", exceptions only', () => {
  for (const cfg of [IL_ASH, IL_SEF, DIA_ASH, DIA_SEF]) {
    for (let y = 5770; y <= 5810; y++) {
      let hd = new HDate(1, months.TISHREI, y);
      let geshemStarts = 0, talStarts = 0, tuStarts = 0;
      for (let i = 0; i < HDate.daysInYear(y); i++, hd = hd.next()) {
        const items = texts(hd, cfg);
        const all = items.map(x => x.text + ' ' + (x.note ?? '')).join(' | ');
        assert.ok(!(all.includes('משיב הרוח ומוריד הגשם') && /(^| )מוריד הטל/.test(items.filter(x => x.id === 'geshem').map(x => x.text).join())), `both geshem/tal ${hd}: ${all}`);
        assert.ok(items.filter(x => x.id === 'geshem').length <= 1, `two geshem items ${hd}`);
        assert.ok(items.filter(x => x.id === 'talUmatar').length <= 1, `two talUmatar items ${hd}`);
        assert.ok(!/^אומרים תחנון/.test(all), `"אומרים תחנון" shown ${hd}`);
        if (hd.getDay() === 6) assert.ok(!items.some(x => x.id === 'tachanun'), `tachanun item on Shabbat ${hd}`);
        for (const it of items) {
          if (it.id === 'geshem' && it.emphasis === 'start' && it.text.startsWith('משיב')) geshemStarts++;
          if (it.id === 'geshem' && it.emphasis === 'start' && !it.text.startsWith('משיב')) talStarts++;
          if (it.id === 'talUmatar' && it.emphasis === 'start') tuStarts++;
        }
      }
      assert.equal(geshemStarts, 1, `${cfg.tzid} ${cfg.nusach} ${y} geshem start`);
      assert.equal(talStarts, 1, `${cfg.tzid} ${cfg.nusach} ${y} tal start`);
      // announce day(s) + the start day: 2, or 3 when it starts on Motzaei Shabbat (Fri + Shabbat announce)
      assert.ok(tuStarts === 2 || tuStarts === 3, `${cfg.tzid} ${cfg.nusach} ${y} tal umatar starts: ${tuStarts}`);
    }
  }
});

test('Ashkenaz in the diaspora shows nothing for gevurot in summer; Israel Ashkenaz shows מוריד הטל', () => {
  const summer = new HDate(10, months.TAMUZ, 5787);
  assert.equal(byId(summer, DIA_ASH, 'geshem'), undefined);
  assert.equal(byId(summer, IL_ASH, 'geshem')!.text, 'מוריד הטל');
  assert.equal(byId(summer, DIA_SEF, 'geshem')!.text, 'מוריד הטל');
});

test('transition days are emphasised with the exact change', () => {
  const sa = byId(new HDate(22, months.TISHREI, 5787), IL_ASH, 'geshem')!;
  assert.equal(sa.emphasis, 'start'); assert.match(sa.note!, /במוסף מתחילים/);
  const p = byId(new HDate(15, months.NISAN, 5787), DIA_ASH, 'geshem')!;
  assert.equal(p.text, 'מפסיקים לומר משיב הרוח');
  // Israel 5786: 7 Cheshvan is a weekday (Wed 29.10.2025) -> 6 Cheshvan announces "tonight"
  const eve = byId(new HDate(6, months.CHESHVAN, 5786), IL_ASH, 'talUmatar')!;
  assert.equal(eve.text, 'ותן ברכה'); assert.match(eve.note!, /^הערב בערבית מתחילים לומר ותן טל ומטר/);
  assert.equal(byId(new HDate(7, months.CHESHVAN, 5786), IL_ASH, 'talUmatar')!.emphasis, 'start');
  // Israel 5787: 7 Cheshvan is SUNDAY (18.10.2026), so it starts at Maariv of Motzaei Shabbat:
  // announce "במוצאי שבת" on Friday 5 Cheshvan and Shabbat 6 Cheshvan (the board is frozen on Shabbat)
  assert.equal(new HDate(7, months.CHESHVAN, 5787).getDay(), 0);
  assert.match(byId(new HDate(5, months.CHESHVAN, 5787), IL_ASH, 'talUmatar')!.note!, /^במוצאי שבת בערבית מתחילים/);
  assert.match(byId(new HDate(6, months.CHESHVAN, 5787), IL_ASH, 'talUmatar')!.note!, /^במוצאי שבת בערבית מתחילים/);
  assert.equal(byId(new HDate(7, months.CHESHVAN, 5787), IL_ASH, 'talUmatar')!.emphasis, 'start');
  // A start day that IS Shabbat/Yom Tov is pushed to the first weekday Amidah (Diaspora: 5.12.2026 is Shabbat? check generically)
  for (let y = 5770; y <= 5810; y++) {
    for (const cfg of [IL_ASH, DIA_ASH]) {
      let d = new HDate(1, months.TISHREI, y), firstWinter: HDate | null = null;
      for (let i = 0; i < 200 && !firstWinter; i++, d = d.next()) {
        const it = byId(d, cfg, 'talUmatar');
        if (it && it.text.includes('טל ומטר') && it.emphasis === 'start' && it.note === 'מתחילים לומר מתפילת ערבית') firstWinter = d;
      }
      assert.ok(firstWinter, `${y} ${cfg.tzid}: no start day`);
      assert.ok(firstWinter!.getDay() !== 6, `${y} ${cfg.tzid}: start day is Shabbat`);
    }
  }
  // Sefardi wording
  assert.match(byId(new HDate(7, months.CHESHVAN, 5786), IL_SEF, 'talUmatar')!.text, /ברך עלינו/);
});

test('30-day reminders after a change, then normal', () => {
  assert.equal(byId(new HDate(1, months.CHESHVAN, 5787), IL_ASH, 'geshem')!.emphasis, 'reminder'); // 9 days in
  assert.equal(byId(new HDate(25, months.CHESHVAN, 5787), IL_ASH, 'geshem')!.emphasis, 'normal');  // > 30 days
  assert.equal(byId(new HDate(19, months.CHESHVAN, 5787), IL_ASH, 'talUmatar')!.emphasis, 'reminder'); // Friday
  assert.equal(byId(new HDate(20, months.CHESHVAN, 5787), IL_ASH, 'talUmatar'), undefined);              // Shabbat
  assert.equal(byId(new HDate(20, months.KISLEV, 5787), IL_ASH, 'talUmatar')!.emphasis, 'normal');
});

test('no Birkat HaShanim item on Shabbat / Yom Tov (no weekday Amidah)', () => {
  assert.equal(byId(new HDate(25, months.KISLEV, 5787), IL_ASH, 'talUmatar'), undefined); // Shabbat 5.12.2026
  assert.equal(byId(new HDate(15, months.NISAN, 5787), IL_ASH, 'talUmatar'), undefined);  // Pesach I
});

test('Monday 20 Kislev 5787 (the mockup day), Israel Ashkenaz: exactly the seasonal pair', () => {
  const items = texts(new HDate(20, months.KISLEV, 5787), IL_ASH);
  assert.deepEqual(items.map(i => i.text), ['משיב הרוח ומוריד הגשם', 'ותן טל ומטר לברכה']);
});

test('Erev Chanukah (Friday 24 Kislev 5787): no exception shown for Friday mincha; night: Al HaNissim + Hallel', () => {
  const day = texts(new HDate(24, months.KISLEV, 5787), IL_ASH).map(i => i.id);
  assert.ok(!day.includes('tachanun'));
  const night = texts(new HDate(25, months.KISLEV, 5787), IL_ASH).map(i => i.id);
  assert.ok(night.includes('alHanisim') && night.includes('hallel'));
});

test('Yom Kippur: no "ובברכת המזון" on a fast day', () => {
  for (const y of [5787, 5788, 5790]) {
    const items = tefillahDisplay(new HDate(10, 'Tishrei', y), {latitude: 32.175, longitude: 34.90694, tzid: 'Asia/Jerusalem', il: true, nusach: 'ashkenaz'});
    assert.equal(items.find(i => i.id === 'yaalehVeyavo')?.note, 'בתפילה');
    assert.ok(!items.some(i => (i.note ?? '').includes('ברכת המזון')));
  }
});
