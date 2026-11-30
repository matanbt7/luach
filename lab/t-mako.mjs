// Infer each city's candle-lighting minutes from mako's published table (Fri 4 Dec 2026)
// and compare mako's exit / RT columns to our computed 8.5° and sunset+72.
import fs from 'node:fs';
import {Zmanim, GeoLocation, HDate} from '@hebcal/core';
const cities = JSON.parse(fs.readFileSync('../knowledge/data/israel-cities.json','utf8'));
const mako = {'ירושלים':['15:54','17:14','17:47'],'תל אביב':['16:17','17:16','17:48'],'חיפה':['16:03','17:13','17:45'],'באר שבע':['16:19','17:17','17:49'],'נתניה':['16:17','17:15','17:47'],'טבריה':['16:13','17:11','17:43'],'צפת':['16:13','17:11','17:43'],'בית שאן':['16:14','17:12','17:44'],'כפר סבא':['16:17','17:15','17:47'],'רעננה':['16:17','17:15','17:47'],'אשדוד':['16:19','17:17','17:49'],'אשקלון':['16:19','17:17','17:49'],'אלעד':['16:15','17:15','17:47'],'בני ברק':['16:14','17:16','17:48'],'מודיעין עילית':['16:08','17:15','17:47'],'מודיעין':['16:17','17:15','17:47'],'פתח תקווה':['16:17','17:15','17:47'],'ראשון לציון':['16:18','17:16','17:48'],'רחובות':['16:18','17:16','17:48'],'בית שמש':['16:17','17:15','17:48'],'אילת':['16:22','17:19','17:53'],'אריאל':['16:16','17:14','17:46'],'קריית שמונה':['16:12','17:10','17:42'],'כרמיאל':['16:14','17:12','17:44'],'עכו':['16:14','17:13','17:45'],'לוד':['16:18','17:16','17:48'],'רמלה':['16:17','17:15','17:48'],'הרצליה':['16:17','17:15','17:47'],'רמת גן':['16:18','17:16','17:48'],'גבעתיים':['16:18','17:16','17:48'],'נהריה':['16:14','17:13','17:44'],'עפולה':['16:14','17:13','17:44'],'נשר':['16:03','17:13','17:45'],'קריית ביאליק':['16:03','17:13','17:45'],'קריית מוצקין':['16:03','17:13','17:45'],'קריית ים':['16:03','17:13','17:45'],'קריית אתא':['16:03','17:13','17:45'],'קצרין':['16:12','17:10','17:42']};
const toMin = s => { const [h,m]=s.split(':').map(Number); return h*60+m; };
const local = d => { const p = new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jerusalem',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(d).reduce((a,x)=>(a[x.type]=x.value,a),{}); return +p.hour*60 + +p.minute + +p.second/60; };
const rows = [];
for (const [he,[c,ex,rt]] of Object.entries(mako)) {
  const city = cities.find(x=>x.he===he); if (!city) { rows.push(`${he}: no coords`); continue; }
  const gl = new GeoLocation(he, city.latitude, city.longitude, Math.max(0, city.elevation ?? 0), 'Asia/Jerusalem');
  const fri = new Zmanim(gl, new HDate(new Date(2026,11,4)), false), sat = new Zmanim(gl, new HDate(new Date(2026,11,5)), false);
  const ss = local(fri.sunset()), ssSat = local(sat.sunset());
  rows.push(`${he.padEnd(14)} elev ${String(city.elevation).padStart(4)} | sunset ${(ss/60|0)}:${String(Math.floor(ss%60)).padStart(2,'0')} | candle mins ≈ ${(ss - toMin(c)).toFixed(1)} | exit-8.5° diff ${(toMin(ex) - local(sat.tzeit(8.5))).toFixed(1)} | RT-72 diff ${(toMin(rt) - (ssSat+72)).toFixed(1)}`);
}
console.log(rows.join('\n'));
