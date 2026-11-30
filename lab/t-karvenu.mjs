// Compare our Or HaChaim profile with karvenu.co.il (Or HaChaim) for 30 Nov 2026
import {zmanimByProfile, LABELS_HE} from './zmanim-profiles.mjs';
const ref = {
  'Kfar Saba': {cfg:{latitude:32.175, longitude:34.90694, elevation:57, tzid:'Asia/Jerusalem'},
    k:{alot:'05:20',misheyakir:'05:25',sunrise:'06:21',shmaMGA:'08:24',shmaGRA:'08:55',tfilaMGA:'09:26',tfilaGRA:'09:46',chatzot:'11:29',minchaGedola:'11:59',minchaKetana:'14:28',plag:'15:44',sunset:'16:37',tzeit:'16:48',tzeitRT:'17:38'}},
  'Beit Shean': {cfg:{latitude:32.49658, longitude:35.4965, elevation:-120, tzid:'Asia/Jerusalem'},
    k:{alot:'05:20',misheyakir:'05:25',sunrise:'06:21',shmaMGA:'08:23',shmaGRA:'08:54',tfilaMGA:'09:24',tfilaGRA:'09:45',chatzot:'11:27',minchaGedola:'11:57',minchaKetana:'14:25',plag:'15:40',sunset:'16:32',tzeit:'16:44',tzeitRT:'17:34'}},
};
const hm = d => d.toLocaleTimeString('en-GB',{timeZone:'Asia/Jerusalem',hour:'2-digit',minute:'2-digit'});
const hms = d => d.toLocaleTimeString('en-GB',{timeZone:'Asia/Jerusalem'});
const toMin = s => { const [h,m]=s.split(':').map(Number); return h*60+m; };
for (const useElev of [false, true]) {
 for (const [city, {cfg, k}] of Object.entries(ref)) {
  const z = zmanimByProfile({...cfg, useElevation: useElev}, {y:2026,m:11,d:30}, 'orHachaim');
  let worst = 0; const rows = [];
  for (const key of Object.keys(k)) {
    const ours = z[key]; const diff = (ours.getTime()/60000 % 1440 + 1440 + 120) % 1440 - toMin(k[key]); // +120 = UTC+2
    worst = Math.max(worst, Math.abs(diff));
    rows.push(`${LABELS_HE[key]} ${hms(ours)} vs ${k[key]} (${diff>=0?'+':''}${diff.toFixed(1)})`);
  }
  console.log(`== ${city} elevation=${useElev}: worst ${worst.toFixed(1)} min`); console.log('  ' + rows.join('\n  '));
 }
}
