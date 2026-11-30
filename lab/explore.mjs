// Exploration: dump a Hebrew year of events for Israel (Jerusalem) and Diaspora (New York)
import {HebrewCalendar, Location, HDate, flags} from '@hebcal/core';
import '@hebcal/learning';

const year = Number(process.argv[2] || 5787);
const il = process.argv[3] !== 'diaspora';
const loc = il ? Location.lookup('Jerusalem') : Location.lookup('New York');

const events = HebrewCalendar.calendar({
  year, isHebrewYear: true, il, location: loc,
  candlelighting: true, sedrot: true, omer: false, molad: true,
  shabbatMevarchim: true, yizkor: true, locale: 'he',
});
for (const ev of events) {
  const d = ev.getDate();
  const g = d.greg();
  const gs = `${g.getFullYear()}-${String(g.getMonth()+1).padStart(2,'0')}-${String(g.getDate()).padStart(2,'0')}`;
  const time = ev.eventTime ? ' @' + ev.eventTimeStr : '';
  console.log(`${gs} ${'א ב ג ד ה ו ש'.split(' ')[g.getDay()]} | ${d.renderGematriya(true)} | ${ev.render('he')}${time} | ${ev.getFlags()}`);
}
