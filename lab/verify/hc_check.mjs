import {Zmanim, GeoLocation} from '@hebcal/core';
const gl = new GeoLocation('Jerusalem', 31.778, 35.2354, 0, 'Asia/Jerusalem');
for (const s of ['2027-01-15','2027-03-20','2027-05-31','2027-09-01','2027-12-21']) {
  const [y,m,d]=s.split('-').map(Number);
  const z = new Zmanim(gl, new Date(y,m-1,d), false);
  const f = x => x.toLocaleTimeString('en-GB',{timeZone:'Asia/Jerusalem'});
  console.log(s,'sunrise',f(z.seaLevelSunrise()),'sunset',f(z.seaLevelSunset()),'chatzot',f(z.chatzot()));
}
