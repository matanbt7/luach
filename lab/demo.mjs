// Print the board for a given instant: node demo.mjs "2026-12-04T19:30" [jerusalem|telaviv|newyork]
import {boardData, fmtTime} from './shul-engine.mjs';

const CITIES = {
  jerusalem: {latitude: 31.778, longitude: 35.2354, tzid: 'Asia/Jerusalem', il: true, cityName: 'Jerusalem', nusach: 'ashkenaz', candleLightingMins: 40, walledCity: true},
  telaviv: {latitude: 32.0809, longitude: 34.7806, tzid: 'Asia/Jerusalem', il: true, cityName: 'Tel Aviv', nusach: 'sefard'},
  newyork: {latitude: 40.7128, longitude: -74.006, tzid: 'America/New_York', il: false, cityName: 'New York', nusach: 'ashkenaz'},
};
const [iso, city = 'jerusalem'] = process.argv.slice(2);
const cfg = CITIES[city];
// interpret the ISO string as wall-clock time in the city's zone
const guess = new Date(iso + 'Z');
const offMin = (() => { const s = new Intl.DateTimeFormat('en-US', {timeZone: cfg.tzid, timeZoneName: 'longOffset'}).format(guess).match(/GMT([+-]\d\d):?(\d\d)?/); return s ? (parseInt(s[1]) * 60 + Math.sign(parseInt(s[1])) * parseInt(s[2] || '0')) : 0; })();
const now = new Date(guess.getTime() - offMin * 60000);

const b = boardData(now, cfg);
const t = d => fmtTime(d, cfg.tzid);
console.log(`=== ${cfg.cityName} ${iso} ===`);
console.log(`יום ${b.weekday} | ${b.hebrewDate}${b.afterSunset ? ' (אחרי השקיעה)' : ''}`);
if (b.holidaysToday.length) console.log('היום:', b.holidaysToday.join(', '));
console.log('זמנים:', b.zmanim.map(z => `${z.he} ${z.text}`).join(' | '));
const s = b.shabbat;
console.log(`שבת ${s.dateText}: ${s.parsha ?? s.readingName} [${s.titles.join(", ")}] נרות-הערב:${b.chanukahCandlesTonight ?? "-"} | הדלקת נרות ${t(s.candleLighting)} | צאת ${t(s.havdalah)} | ר"ת ${t(s.havdalahRabbeinuTam)}`);
console.log(`  הפטרה: ${s.haftara}   (אשכנז: ${s.haftaraAshkenaz} | ספרד: ${s.haftaraSefard})`, Object.keys(s.reason).length ? JSON.stringify(s.reason) : '');
if (s.mevarchim) console.log(`  מברכים: ${s.mevarchim.announcement} | ${s.mevarchim.molad.traditional} | ${s.mevarchim.molad.short}`);
if (b.omer) console.log('עומר:', b.omer.text, '|', b.omer.sefira);
const tf = b.tefillah;
console.log(`תפילה: ${tf.mashivHaruach}${tf.mashivHaruachNote ? ' (' + tf.mashivHaruachNote + ')' : ''} | ${tf.talUmatarText} | יעלה ויבוא:${tf.yaalehVeyavo ? 'כן' : 'לא'} | על הניסים:${tf.alHanisim ? 'כן' : 'לא'} | עננו:${tf.aneinu ? 'כן' : 'לא'} | הלל:${tf.hallel ?? 'אין'} | תחנון ש:${tf.tachanun.shacharit ? 'כן' : 'לא'} מ:${tf.tachanun.mincha ? 'כן' : 'לא'}`);
console.log('לימוד:', Object.values(b.learning).join(' | '));
console.log('בקרוב:', b.upcoming.slice(0, 6).map(u => `${u.dateText} ${u.name}`).join(' | '));
