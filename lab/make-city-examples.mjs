// Writes knowledge/examples-kfar-saba-beit-shean.md: zmanim by method for two cities, one winter + one summer day
import fs from 'node:fs';
import {zmanimByProfile, LABELS_HE, PROFILES} from './zmanim-profiles.mjs';
import {shabbatTimes} from './shul-engine.mjs';
import {HDate} from '@hebcal/core';
const cities = JSON.parse(fs.readFileSync('../knowledge/data/israel-cities.json', 'utf8'));
const pick = he => { const c = cities.find(x => x.he === he); return {latitude: c.latitude, longitude: c.longitude, elevation: c.elevation ?? c.elevationApprox ?? 0, tzid: c.tzid, il: true, cityName: c.en, useElevation: true}; };
const t = d => d && !isNaN(d) ? new Intl.DateTimeFormat('en-GB', {timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).format(d) : '—';
let md = '# דוגמאות: כפר סבא ובית שאן לפי שיטות\n\nנוצר אוטומטית ע"י `lab/make-city-examples.mjs` (hebcal 6.17.0). גובה מחושב (`useElevation`); בית שאן מתחת לפני הים, ולכן מחושב בגובה 0.\n\n';
for (const he of ['כפר סבא', 'בית שאן']) {
  const cfg = pick(he);
  for (const [label, civil] of [['יום שני 30.11.2026 (חורף)', {y: 2026, m: 11, d: 30}], ['יום שני 21.6.2027 (קיץ)', {y: 2027, m: 6, d: 21}]]) {
    md += `## ${he}: ${label}\nקואורדינטות ${cfg.latitude}, ${cfg.longitude}, גובה ${cfg.elevation} מ'\n\n| זמן | ${Object.values(PROFILES).map(p => p.he).join(' | ')} |\n|---|${Object.keys(PROFILES).map(() => '---').join('|')}|\n`;
    const all = Object.keys(PROFILES).map(p => zmanimByProfile(cfg, civil, p));
    for (const k of Object.keys(LABELS_HE)) md += `| ${LABELS_HE[k]} | ${all.map(z => t(z[k])).join(' | ')} |\n`;
    md += '\n';
  }
  md += `### שבת וישב (4-5.12.2026), ${he}\n| הגדרה | הדלקת נרות | צאת שבת (8.5°) | ר"ת |\n|---|---|---|---|\n`;
  for (const m of [18, 20, 30]) { const s = shabbatTimes(new HDate(new Date(2026, 11, 5)), {...cfg, candleLightingMins: m}); md += `| ${m} דק' | ${t(s.candleLighting)} | ${t(s.havdalah)} | ${t(s.havdalahRabbeinuTam)} |\n`; }
  md += '\n';
}
md += '**השוואה למקורות שפורסמו (30.11.2026):** karvenu.co.il (אור החיים) כפר סבא: עלות 05:20, נץ 06:21, ק"ש מג"א 08:24, גר"א 08:55, שקיעה 16:37, צאה"כ 16:48, ר"ת 17:38. בית שאן: נץ 06:21, שקיעה 16:32, צאה"כ 16:44. mako (4.12): כפר סבא 16:17/17:15/17:47, בית שאן 16:14/17:12/17:44. כולם בטווח דקה מהעמודות המתאימות למעלה (נבדק ב-`test-engine.mjs`).\n';
fs.writeFileSync('../knowledge/examples-kfar-saba-beit-shean.md', md);
console.log(md.slice(0, 2500));
