import {HDate, HebrewCalendar} from '@hebcal/core';
import {getLeyningOnDate, formatAliyahWithBook} from '@hebcal/leyning';
const fmt = h => !h ? '-' : (Array.isArray(h) ? h : [h]).map(a=>`${a.k} ${a.b}-${a.e}`).join('; ');
const dates = process.argv.slice(2);
for (const s of dates) {
  const [y,m,d] = s.split('-').map(Number);
  const hd = new HDate(new Date(y,m-1,d));
  for (const il of [true,false]) {
    const ls = getLeyningOnDate(hd, il, true, 'he');
    for (const l of ls) console.log(s, il?'IL ':'DIA', hd.renderGematriya(true), '|', l.name.he, '|', l.summary, '| haft:', l.haftara, '| seph:', l.sephardic ?? '', '| reason:', JSON.stringify(l.reason ?? {}), Object.keys(l).join(','));
  }
}
