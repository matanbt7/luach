// Dump hebcal results for cross-checking against independent Python libraries.
// Output: JSON lines files in ./verify/
import {HDate, getSedra, HebrewCalendar, flags, Molad} from '@hebcal/core';
import fs from 'node:fs';

fs.mkdirSync('verify', {recursive: true});

// 1) Gregorian -> Hebrew for every day 1900-01-01 .. 2150-12-31
{
  const out = [];
  let d = new Date(1900, 0, 1);
  const end = new Date(2150, 11, 31);
  let hd = new HDate(d);
  while (d <= end) {
    out.push(`${d.getFullYear()}-${d.getMonth()+1}-${d.getDate()},${hd.getFullYear()},${hd.getTishreiMonth()},${hd.getDate()},${hd.getMonthName()}`);
    d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
    hd = hd.next();
  }
  fs.writeFileSync('verify/dates.csv', out.join('\n'));
}

// 2) Parsha on every Shabbat, Hebrew years 5660..5910, IL and Diaspora
for (const il of [true, false]) {
  const out = [];
  for (let y = 5660; y <= 5910; y++) {
    const sedra = getSedra(y, il);
    let sat = new HDate(1, 'Tishrei', y).onOrAfter(6);
    const endY = new HDate(1, 'Tishrei', y + 1);
    while (sat.deltaDays(endY) < 0) {
      const r = sedra.lookup(sat);
      const g = sat.greg();
      out.push(`${g.getFullYear()}-${g.getMonth()+1}-${g.getDate()},${r.chag ? 'CHAG' : r.parsha.join('-')}`);
      sat = sat.add(7);
    }
  }
  fs.writeFileSync(`verify/parsha-${il ? 'il' : 'dia'}.csv`, out.join('\n'));
}

// 3) Molad for every month 5700..5900 (traditional, Jerusalem time)
{
  const out = [];
  for (let y = 5700; y <= 5900; y++) {
    const n = HDate.monthsInYear(y);
    for (let m = 1; m <= n; m++) {
      const mol = new Molad(y, m);
      out.push(`${y},${m},${mol.getDow()},${mol.getHour()},${mol.getMinutes()},${mol.getChalakim()}`);
    }
  }
  fs.writeFileSync('verify/molad.csv', out.join('\n'));
}

// 4) Major holidays dates 5700..5900 (IL and diaspora)
for (const il of [true, false]) {
  const out = [];
  const evs = HebrewCalendar.calendar({year: 5700, isHebrewYear: true, numYears: 201, il, noModern: true, noMinorFast: false, noSpecialShabbat: true, noRoshChodesh: true});
  for (const ev of evs) {
    const g = ev.getDate().greg();
    out.push(`${g.getFullYear()}-${g.getMonth()+1}-${g.getDate()},${ev.getDesc()}`);
  }
  fs.writeFileSync(`verify/holidays-${il ? 'il' : 'dia'}.csv`, out.join('\n'));
}
console.log('done');
