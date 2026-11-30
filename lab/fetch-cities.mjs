// Build knowledge/data/israel-cities.json from hebcal.com geonames lookup (lat/lon/elevation/geonameid).
// Public API, no personal data sent. Polite: one request at a time with a pause.
import fs from 'node:fs';

const CITIES = [
  ['ירושלים', 'Jerusalem'], ['תל אביב', 'Tel Aviv'], ['חיפה', 'Haifa'], ['באר שבע', 'Beersheba'], ['כפר סבא', 'Kfar Saba'],
  ['בית שאן', 'Bet Shean'], ['רעננה', "Ra'anana"], ['הוד השרון', 'Hod HaSharon'], ['הרצליה', 'Herzliya'], ['נתניה', 'Netanya'],
  ['פתח תקווה', 'Petah Tikva'], ['בני ברק', 'Bnei Brak'], ['רמת גן', 'Ramat Gan'], ['גבעתיים', 'Givatayim'], ['חולון', 'Holon'],
  ['בת ים', 'Bat Yam'], ['ראשון לציון', 'Rishon LeZiyyon'], ['רחובות', 'Rehovot'], ['נס ציונה', 'Ness Ziona'], ['אשדוד', 'Ashdod'],
  ['אשקלון', 'Ashkelon'], ['קריית גת', 'Kiryat Gat'], ['קריית מלאכי', "Kiryat Mal'akhi"], ['שדרות', 'Sderot'], ['נתיבות', 'Netivot'],
  ['אופקים', 'Ofakim'], ['דימונה', 'Dimona'], ['ערד', 'Arad'], ['אילת', 'Eilat'], ['מצפה רמון', 'Mitzpe Ramon'],
  ['ירוחם', 'Yeruham'], ['לוד', 'Lod'], ['רמלה', 'Ramla'], ['מודיעין', "Modi'in"], ['מודיעין עילית', "Modi'in Illit"],
  ['אלעד', "El'ad"], ['ראש העין', "Rosh Ha'Ayin"], ['בית שמש', 'Beit Shemesh'], ['ביתר עילית', 'Beitar Illit'], ['מעלה אדומים', "Ma'ale Adumim"],
  ['אפרת', 'Efrat'], ['אריאל', 'Ariel'], ['עמנואל', 'Immanuel'], ['קרני שומרון', 'Karnei Shomron'], ['קריית ארבע', 'Kiryat Arba'],
  ['טבריה', 'Tiberias'], ['צפת', 'Safed'], ['כרמיאל', "Karmi'el"], ['נהריה', 'Nahariyya'], ['עכו', 'Acre'],
  ['קריית שמונה', 'Kiryat Shmona'], ['קצרין', 'Katzrin'], ['עפולה', 'Afula'], ['נוף הגליל', 'Nof HaGalil'], ['מגדל העמק', "Migdal HaEmek"],
  ['יקנעם', "Yokne'am"], ['זכרון יעקב', "Zikhron Ya'akov"], ['חדרה', 'Hadera'], ['אור עקיבא', 'Or Akiva'], ['פרדס חנה כרכור', 'Pardes Hanna-Karkur'],
  ['קריית אתא', 'Kiryat Ata'], ['קריית ביאליק', 'Kiryat Bialik'], ['קריית מוצקין', 'Kiryat Motzkin'], ['קריית ים', 'Kiryat Yam'], ['נשר', 'Nesher'],
  ['טירת כרמל', 'Tirat Karmel'], ['יבנה', 'Yavne'], ['גדרה', 'Gedera'], ['אור יהודה', 'Or Yehuda'], ['יהוד', 'Yehud'],
  ['קריית אונו', 'Kiryat Ono'], ['גבעת שמואל', "Giv'at Shmuel"], ['רמת השרון', 'Ramat HaSharon'], ['כפר יונה', 'Kfar Yona'], ['שוהם', 'Shoham'],
  ['מעלות תרשיחא', "Ma'alot Tarshiha"], ['קריית טבעון', "Kiryat Tiv'on"], ['חריש', 'Harish'], ['טירת צבי', 'Tirat Zvi'], ['עין גדי', 'Ein Gedi'],
  ['קדומים', 'Kedumim'], ['בית אל', 'Beit El'], ['שילה', 'Shilo'], ['קריית יערים', "Kiryat Ye'arim"], ['צור הדסה', 'Tzur Hadassah'],
  ['מבשרת ציון', 'Mevaseret Zion'], ['גבעת זאב', "Giv'at Ze'ev"], ['אבן יהודה', 'Even Yehuda'], ['קיסריה', 'Caesarea'], ['ראש פינה', 'Rosh Pinna'],
];

const EXTRA = [['מודיעין עילית',8199378],['בית שמש',295432],['קרני שומרון',7535657],['זכרון יעקב',293067],['קדומים',282353],['גבעת זאב',8199386]];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const out = [], missing = [];
for (const [he, en] of CITIES) {
  try {
    const c = await (await fetch(`https://www.hebcal.com/complete?q=${encodeURIComponent(en)}`)).json();
    const hit = (Array.isArray(c) ? c : []).find(x => x.cc === 'IL');
    if (!hit) { missing.push(`${he} (${en})`); continue; }
    await sleep(250);
    const z = await (await fetch(`https://www.hebcal.com/shabbat?cfg=json&geonameid=${hit.id}&gy=2026&gm=12&gd=4`)).json();
    const L = z.location;
    out.push({he, en: L.city ?? en, geonameid: L.geonameid ?? hit.id, latitude: L.latitude, longitude: L.longitude,
      elevation: L.elevation ?? null, tzid: L.tzid, district: L.admin1 ?? null});
    process.stdout.write('.');
    await sleep(250);
  } catch (e) { missing.push(`${he} (${en}): ${e.message}`); }
}
for (const [he, id] of EXTRA) {
  const z = await (await fetch(`https://www.hebcal.com/shabbat?cfg=json&geonameid=${id}&gy=2026&gm=12&gd=4`)).json();
  const L = z.location;
  out.push({he, en: L.city, geonameid: id, latitude: L.latitude, longitude: L.longitude, elevation: L.elevation ?? null, tzid: L.tzid, district: L.admin1 ?? null});
  const i = missing.findIndex(m => m.startsWith(he)); if (i >= 0) missing.splice(i, 1);
  await sleep(250);
}
fs.mkdirSync('../knowledge/data', {recursive: true});
fs.writeFileSync('../knowledge/data/israel-cities.json', JSON.stringify(out, null, 1));
console.log(`\n${out.length} cities saved; missing: ${missing.join(', ') || 'none'}`);
