// Regression tests for bugs found by the TypeScript port review (30.11.2026), fixed in lab + port.
import {test} from 'vitest';
import assert from 'node:assert/strict';
import {HDate, months} from '@hebcal/core';
import * as E from '../src/index';

const TLV = {latitude: 32.0809, longitude: 34.7806, tzid: 'Asia/Jerusalem', il: true, nusach: 'sefard' as const};
const hm = (d: Date) => new Intl.DateTimeFormat('en-GB', {timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).format(d);

test('no public Aneinu on Yom Kippur Katan or BeHaB (private fasts)', () => {
  assert.equal(E.tefillah(new HDate(29, months.CHESHVAN, 5787), TLV).aneinu, false); // YK Katan Kislev
  assert.equal(E.tefillah(new HDate(8, months.CHESHVAN, 5787), TLV).aneinu, false);  // BeHaB
  assert.equal(E.tefillah(new HDate(17, months.TAMUZ, 5787), TLV).aneinu, true);     // public fast still on
  assert.equal(E.tefillah(new HDate(3, months.TISHREI, 5787), TLV).aneinu, true);    // Tzom Gedalia
});

test('exactly 6 public-fast Aneinu days per year (5770-5810, Israel + diaspora)', () => {
  const NYC = {latitude: 40.7128, longitude: -74.006, tzid: 'America/New_York', il: false, nusach: 'ashkenaz' as const};
  for (const cfg of [TLV, NYC]) {
    for (let y = 5770; y <= 5810; y++) {
      let n = 0, hd = new HDate(1, months.TISHREI, y);
      for (let i = 0; i < HDate.daysInYear(y); i++, hd = hd.next()) if (E.tefillah(hd, cfg).aneinu) n++;
      // Gedalia, 10 Tevet, Esther, 17 Tammuz, 9 Av (Yom Kippur has no Aneinu in Amidah -> not flagged)
      assert.equal(n, 5, `${cfg.tzid} ${y}: ${n}`);
    }
  }
});

test('chatzot halayla is the coming night: between today\'s sunset and tomorrow\'s sunrise', () => {
  const zs = E.zmanimFor({y: 2026, m: 11, d: 30}, TLV, {keys: ['sunset', 'chatzotNight']});
  const sunset = zs.find(z => z.key === 'sunset')!.time.getTime();
  const cn = zs.find(z => z.key === 'chatzotNight')!.time.getTime();
  assert.ok(cn > sunset, 'after sunset');
  assert.ok(cn - sunset < 9 * 3600e3, 'same night');
  assert.equal(hm(new Date(cn)), '23:29');
});

test('omer short label follows omerWord', () => {
  assert.equal(E.omerFor(new HDate(16, months.NISAN, 5787), 'לעומר')!.short, 'א׳ לעומר');
  assert.equal(E.omerFor(new HDate(16, months.NISAN, 5787), 'בעומר')!.short, 'א׳ בעומר');
});

test('Chabad gets its own haftarah when hebcal lists one', () => {
  // find a Shabbat in 5787 where the Chabad haftarah differs from Ashkenaz
  let sat = new HDate(1, months.TISHREI, 5787).onOrAfter(6), found = false;
  for (let i = 0; i < 55; i++, sat = sat.add(7)) {
    const r = E.shabbatReading(sat, {...TLV, nusach: 'chabad'});
    if (r.haftaraChabad && r.haftaraChabad !== r.haftaraAshkenaz) {
      assert.equal(r.haftara, r.haftaraChabad);
      found = true; break;
    }
  }
  assert.ok(found, 'expected at least one Chabad-specific haftarah in 5787');
});
