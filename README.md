# לוח בית כנסת: מאגר ידע, מנוע מאומת וסקילים

> **חדשים בפרויקט? מתחילים ב-[START-HERE.md](START-HERE.md)** · [English](START-HERE.en.md) · [מצב הפרויקט](PROJECT-STATUS.md) · [ארכיטקטורה](docs/ARCHITECTURE.md) · [איך תורמים](CONTRIBUTING.md)


**הורדה:** [מחשב Windows: LuachSetup.exe](https://github.com/matanbt7/luach/releases/latest/download/LuachSetup.exe) · [סטרימר: luach-tv.apk](https://github.com/matanbt7/luach/releases/latest/download/luach-tv.apk) · [התחלה מהירה](docs/guides/00-hatchala-mehira.md)


מטרה: לבנות לוח דיגיטלי לבית כנסת שמציג **רק מידע נכון**: תאריך עברי, זמני היום (גם בכפר סבא, בבית שאן ובכל עיר), שבת, פרשה והפטרה לפי נוסח, ברכת החודש והמולד, עומר, שינויי תפילה, לימוד יומי, אזכרות והילולות, לפי מנהג אשכנז, ספרד או חב"ד.

## מה יש כאן
| תיקייה | תוכן |
|---|---|
| [knowledge/](knowledge/) | 17 קבצי ידע (עברית) + [data/](knowledge/data/) (85 ערים, 67 הילולות, השוואות) |
| [lab/](lab/) | המנוע (`shul-engine.mjs`, `zmanim-profiles.mjs`), בדיקות (`test-engine.mjs`), אימות מול ספריות עצמאיות (`verify.py`, `dump-*.mjs`), הדגמה (`demo.mjs`) |
| [.claude/skills/](.claude/skills/) | 3 סקילים: `shul-calendar-engine`, `shul-board-builder`, `shul-accuracy-check` |
| [docs/halacha/he/](docs/halacha/he/) | **מסמך ההלכה של המוצר** ([HALACHA.md](docs/halacha/he/HALACHA.md)) + [דף אישור רב](docs/halacha/he/RAV-APPROVAL.md) |
| [docs/design/](docs/design/DESIGN.md) | שפת עיצוב, טוקנים, [מסכי mockup](https://claude.ai/artifact/9bTeHzbbYmYxCv6bEA69FJ) |
| [apps/web/](apps/web/) | **אפליקציית הלוח** (Preact + Vite): המסכים, 10 הערכות, מצב שבת/חג, הגדרות והדמיה. הפעלה: `start-demo.cmd` או `npm run demo` ([מדריך](docs/guides/04-hadgama-windows.md)) |
| [apps/android/](apps/android/README.md) | **אפליקציית הסטרימר**: מעטפת Android TV + שרת המכשיר ב-Kotlin (עובר את כל 31 בדיקות התאימות). APK ב-`dist/` |
| [apps/windows/](apps/windows/) | התקנה קבועה ב-Windows: `install-windows.cmd` (שירות שעולה בכניסה, Edge במסך מלא) |
| [apps/android-spike/](apps/android-spike/README.md) | ספייק Android TV (שלב 0): WebView + שרת מקומי + בדיקה עצמית של המנוע. ה-APK נבנה; עוד לא נבדק על מכשיר אמיתי |
| [lab/selftest/](lab/selftest/) | בדיקה עצמית של המנוע לריצה בתוך ה-WebView של הטלוויזיה (`node lab/selftest/build-selftest.mjs`) |

## מפת הידע
1. [מוצרים ותכונות בשוק](knowledge/01-products-and-features.md)
2. [לוח עברי: כללים](knowledge/02-hebrew-calendar.md)
3. [זמני היום, נרות, צאת שבת](knowledge/03-zmanim.md)
4. [פרשה, קריאה, הפטרה](knowledge/04-torah-reading-haftarah.md)
5. [שינויי תפילה](knowledge/05-tefillah-changes.md)
6. [ר"ח, מברכים, מולד, קידוש לבנה](knowledge/06-rosh-chodesh-molad-kiddush-levana.md)
7. [עומר, חנוכה, פורים, צומות](knowledge/07-omer-chanukah-purim-fasts.md)
8. [יארצייט ואזכרות](knowledge/08-yahrzeit-memorial.md)
9. [לימוד יומי](knowledge/09-daily-learning.md)
10. [הלכה של מסך בבית הכנסת ומצב שבת](knowledge/10-halacha-of-the-screen.md)
11. [ארכיטקטורה טכנית](knowledge/11-technical-architecture.md)
12. [איך אימתנו](knowledge/12-verification.md) · [תוצאות](knowledge/verification-results.txt)
13. [מלכודות: צ'קליסט](knowledge/13-pitfalls.md)
14. [שיטות זמנים לפי קהילה: גר"א, אור החיים, חזון שמים, חב"ד](knowledge/14-zmanim-methods-by-community.md)
15. [ערים בישראל: גובה, מנהגי הדלקה, כפר סבא, בית שאן](knowledge/15-israel-cities.md) · [דוגמאות מלאות](knowledge/examples-kfar-saba-beit-shean.md)
16. [מנהגי אשכנז, ספרד, חב"ד, תימן](knowledge/16-minhagim-ashkenaz-sefard-chabad.md)
17. [הילולא דצדיקיא](knowledge/17-hillulot.md)
- [מקורות](knowledge/sources.md)

## הרצה מהירה
```powershell
cd lab; npm install; node --test test-engine.mjs
```
```powershell
node lab/demo.mjs 2027-04-23T19:30 jerusalem
```
