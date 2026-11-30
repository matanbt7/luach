import {boardData, zmanimFor, fmtTime} from './shul-engine.mjs';
const KFS = {latitude: 32.175, longitude: 34.90694, elevation: 57, useElevation: true, tzid: 'Asia/Jerusalem', il: true, cityName: 'Kfar Saba', nusach: 'ashkenaz', candleLightingMins: 18};
function at(iso){const g=new Date(iso+'Z');const m=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Jerusalem',timeZoneName:'longOffset'}).format(g).match(/GMT([+-])(\d\d)/);return new Date(g-(m[1]==='-'?-1:1)*parseInt(m[2])*3600000);}
for (const iso of ['2026-11-30T09:10','2026-12-04T19:30','2027-05-03T20:30']) {
  const b = boardData(at(iso), KFS); const t=d=>fmtTime(d,'Asia/Jerusalem');
  console.log('==',iso, b.weekday, b.hebrewDate, b.holidaysToday, 'candles', b.chanukahCandlesTonight);
  console.log(b.zmanim.map(z=>z.he+' '+z.text).join(' | '));
  const s=b.shabbat; console.log('shabbat',s.dateText,s.parsha,s.titles, t(s.candleLighting),t(s.havdalah),t(s.havdalahRabbeinuTam),'| haft',s.haftara,'| torah',s.torah);
  if(s.mevarchim) console.log('mev',s.mevarchim.announcement,'|',s.mevarchim.molad.traditional);
  console.log('tefila',JSON.stringify(b.tefillah)); if(b.omer) console.log('omer',JSON.stringify(b.omer));
  console.log('learn',JSON.stringify(b.learning)); console.log('upcoming',b.upcoming.slice(0,5).map(u=>u.dateText+' '+u.name).join(' | '));
}
