# קרדיטים ורישיונות · Credits and licences

הלוח בנוי על עבודה של אחרים, ואנחנו מודים להם. כאן מפורט מה לקחנו, מאיפה, ובאיזה רישיון. כל הרישיונות מתירים את השימוש שלנו, בקוד פתוח וחינם.
*This board stands on others' work: what we use, from where, and under which licence.*

## קוד שרץ בלוח · Code shipped in the board
| מה | למה | רישיון |
|---|---|---|
| [@hebcal/core](https://github.com/hebcal/hebcal-es6) 6.17, [@hebcal/hdate](https://github.com/hebcal/hdate) 0.23 | לוח עברי, חגים, זמני היום (מבוסס על NOAA), הדלקת נרות וצאת שבת | GPL-2.0-or-later. **לכן כל הפרויקט ב-GPL** |
| [@hebcal/noaa](https://github.com/hebcal/noaa) | חישובי שמש (תלות של core) | LGPL-2.1 |
| [@hebcal/leyning](https://github.com/hebcal/hebcal-leyning) 10.1 | פרשה, קריאת התורה והפטרה לפי נוסח | BSD-2-Clause |
| [@hebcal/learning](https://github.com/hebcal/hebcal-learning) 6.13 | דף יומי, משנה יומית, רמב"ם, נ"ך, תהילים, חפץ חיים | BSD-2-Clause |
| [Preact](https://preactjs.com) 11, [Hono](https://hono.dev) 4, [zod](https://zod.dev) 4 | ממשק, שרת המכשיר, סכמות | MIT |
| [NanoHTTPD](https://github.com/NanoHttpd/nanohttpd) 2.3.1 | שרת ה-HTTP בסטרימר | BSD-3-Clause |
| [AndroidX core](https://developer.android.com/jetpack/androidx) | מעטפת Android | Apache-2.0 |
| גופנים: Frank Ruhl Libre, Suez One, David Libre, Heebo, Rubik, Assistant (דרך [Fontsource](https://fontsource.org)) | גופנים עבריים, בלי אינטרנט | SIL OFL-1.1 |
| Node.js (בתוך `luach.exe`) | מריץ את שרת המכשיר ב-Windows | MIT (ורישיונות התלויות של Node) |

**מחולל ה-QR** (`apps/web/src/qr.js`) נכתב בפרויקט, לפי האלגוריתם של תקן ISO/IEC 18004 (MIT). לא הועתק קוד.

## נתונים · Data
| מה | מקור | הערה |
|---|---|---|
| קואורדינטות וגובה של ערים | [GeoNames](https://www.geonames.org), דרך נתוני הערים של hebcal | CC BY 4.0 |
| דקות הדלקת נרות לפי עיר (מנהג) | השוואה ללוחות שפורסמו (טבלת mako) וברירות המחדל של hebcal | עובדות (מנהג העיר). הגבאי קובע |
| הילולות | נאסף לפרויקט (`data/hillulot.json`) | עדיין לא מוצג בלוח |
| מקורות ההלכה והמנהג | מפורטים ב[מסמך ההלכה](docs/halacha/he/HALACHA.md) וב-[knowledge/](knowledge/) | |

## כלים לבדיקה ולבנייה בלבד (לא בתוך הלוח) · Verification and build tools (not shipped)
| מה | למה | רישיון |
|---|---|---|
| [kosher-zmanim](https://github.com/BehindTheMath/KosherZmanim) | השוואת זמנים (פער של שנייה לכל היותר) | LGPL-3.0 |
| pyluach, convertdate, astral (Python) | השוואת 91,676 תאריכים, פרשות ומולד | MIT, MIT, Apache-2.0 |
| לוחות אור החיים (karvenu.co.il), טבלת mako | השוואה ידנית בלבד. הנתונים שלהם לא הועתקו | |
| Vite, esbuild, tsx, Vitest, TypeScript, postject, jsQR | בנייה ובדיקות | MIT, MIT, MIT, MIT, Apache-2.0, MIT, Apache-2.0 |

## השראה לעיצוב · Design inspiration
- **מקור:** רעיונות לתוכן ולמבנה נלקחו מסקירת לוחות קיימים בשוק ([docs/design/IDEAS-FROM-MARKET.md](docs/design/IDEAS-FROM-MARKET.md)).
- **מה לא נלקח:** לא הועתקו עיצובים, תמונות או קבצים. כל העיטורים מצוירים בפרויקט.
