// Compare zmanim: @hebcal/core vs kosher-zmanim (KosherJava port) for a full year at several cities.
import {Zmanim, GeoLocation} from '@hebcal/core';
import * as KZ from 'kosher-zmanim';
import fs from 'node:fs';

const cities = [
  ['Jerusalem', 31.778, 35.2354, 'Asia/Jerusalem'],
  ['Tel Aviv', 32.0809, 34.7806, 'Asia/Jerusalem'],
  ['Bnei Brak', 32.0807, 34.8338, 'Asia/Jerusalem'],
  ['Haifa', 32.8184, 34.9885, 'Asia/Jerusalem'],
  ['New York', 40.7128, -74.006, 'America/New_York'],
  ['London', 51.5074, -0.1278, 'Europe/London'],
];
const pairs = [
  ['alos 16.1', z => z.alotHaShachar(), c => c.getAlos16Point1Degrees()],
  ['misheyakir 11.5', z => z.misheyakir(), c => c.getMisheyakir11Point5Degrees()],
  ['sunrise', z => z.seaLevelSunrise(), c => c.getSeaLevelSunrise()],
  ['sof zman shma GRA', z => z.sofZmanShma(), c => c.getSofZmanShmaGRA()],
  ['sof zman shma MGA', z => z.sofZmanShmaMGA(), c => c.getSofZmanShmaMGA()],
  ['sof zman tfila GRA', z => z.sofZmanTfilla(), c => c.getSofZmanTfilaGRA()],
  ['chatzot', z => z.chatzot(), c => c.getChatzos()],
  ['mincha gedola', z => z.minchaGedola(), c => c.getMinchaGedola()],
  ['mincha ketana', z => z.minchaKetana(), c => c.getMinchaKetana()],
  ['plag', z => z.plagHaMincha(), c => c.getPlagHamincha()],
  ['sunset', z => z.seaLevelSunset(), c => c.getSeaLevelSunset()],
  ['tzeit 8.5', z => z.tzeit(8.5), c => c.getTzaisGeonim8Point5Degrees()],
];
const toMs = v => (v == null ? NaN : (v instanceof Date ? v.getTime() : (typeof v.toMillis === 'function' ? v.toMillis() : (v.epochMilliseconds ?? new Date(v).getTime()))));

const worst = {};
const rows = [];
for (const [name, lat, lon, tz] of cities) {
  for (let day = 0; day < 365; day++) {
    const d = new Date(Date.UTC(2027, 0, 1 + day, 12));
    const z = new Zmanim(new GeoLocation(name, lat, lon, 0, tz), d, false);
    const kgl = new KZ.GeoLocation(name, lat, lon, 0, tz);
    const cal = new KZ.ComplexZmanimCalendar(kgl);
    cal.setDate(KZ.DateTime ? KZ.DateTime.fromJSDate(d) : d);
    for (const [label, fh, fk] of pairs) {
      const a = toMs(fh(z)), b = toMs(fk(cal));
      const diff = Math.abs(a - b) / 1000;
      const key = `${name} | ${label}`;
      if (!(key in worst) || diff > worst[key]) worst[key] = diff;
      if (day === 150) rows.push(`${name} 2027-05-31 ${label}: hebcal=${new Date(a).toLocaleTimeString('en-GB', {timeZone: tz})} kz=${new Date(b).toLocaleTimeString('en-GB', {timeZone: tz})}`);
    }
  }
}
console.log('Max abs difference (seconds) over 2027, hebcal vs kosher-zmanim:');
for (const [k, v] of Object.entries(worst)) console.log(`  ${k.padEnd(40)} ${isNaN(v) ? 'NaN' : v.toFixed(1)}`);
fs.writeFileSync('verify/zmanim-sample.txt', rows.join('\n'));
