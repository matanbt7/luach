// Generates coherent mockup scenarios (all data from the real engine) for the design canvas.
// npx tsx lab/gen-scenarios.ts > docs/design/reference/scenarios.json
import {HDate} from '@hebcal/core';
import * as E from '../packages/engine/src/index';

const KFS: E.BoardConfig = {latitude: 32.175, longitude: 34.90694, elevation: 57, useElevation: true, tzid: 'Asia/Jerusalem',
  il: true, cityName: 'Kfar Saba', nusach: 'ashkenaz', candleLightingMins: 18, omerWord: 'לעומר'};
const SC: Record<string, [number, number, number, number, number]> = {
  winter: [2026, 11, 30, 9, 10], chanukah: [2026, 12, 4, 13, 5], omer: [2027, 5, 3, 20, 30],
};
const out: Record<string, unknown> = {};
for (const [id, [y, m, d, h, mi]] of Object.entries(SC)) {
  const now = E.zonedTime({y, m, d}, h, mi, KFS.tzid);
  const b = E.boardData(now, KFS);
  const eff = E.effectiveHebrewDate(now, KFS);
  const t = (x: Date | null | undefined) => (x ? E.fmtTime(x, KFS.tzid) : '');
  const zm = Object.fromEntries(b.zmanim.map(z => [z.key, z.text]));
  const s = b.shabbat;
  const items = E.tefillahDisplay(eff.hd, KFS);
  out[id] = {
    day: (b.afterSunset ? 'ליל ' : 'יום ') + (b.afterSunset ? E.DAYS_HE[(eff.civilHd.getDay() + 1) % 7] : b.weekday),
    date: E.hebDateText(eff.hd), time: `${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}`,
    zm,
    shabbat: {date: s.dateText, name: s.parsha ?? s.readingName, titles: s.titles, candles: t(s.candleLighting), havdalah: t(s.havdalah), rt: t(s.havdalahRabbeinuTam),
      torah: s.torah, haftara: s.haftara, mevarchim: s.mevarchim ? {announcement: s.mevarchim.announcement, molad: s.mevarchim.molad.traditional} : null},
    tefillah: items, omer: b.omer, chanukahTonight: b.chanukahCandlesTonight, holidaysToday: b.holidaysToday,
    learning: b.learning,
  };
}
console.log(JSON.stringify(out, null, 1));
