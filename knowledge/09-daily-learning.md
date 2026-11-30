# 09 · לימוד יומי

`import '@hebcal/learning'` (נרשם אוטומטית), ואז `DailyLearning.lookup(name, hdate, il)` → Event או null.

| שם ב-hebcal | מה | הערה |
|---|---|---|
| `dafyomi` | דף יומי בבלי | מחזור 14 התחיל 5.1.2020 |
| `yerushalmi-vilna` / `yerushalmi-schottenstein` | דף יומי ירושלמי | שתי מהדורות |
| `mishnayomi` | משנה יומית (2 משניות) | |
| `rambam1` / `rambam3` | רמב"ם פרק / 3 פרקים ליום | |
| `seferhamitzvot` | ספר המצוות | |
| `nachyomi`, `tanakhyomi`, `929` | נ"ך יומי, תנ"ך, 929 | |
| `psalms` | תהילים לפי ימי החודש | |
| `chofetzchaim`, `shemirathalashon` | חפץ חיים, שמירת הלשון | |
| `kitzurshulchanaruch`, `arukhhashulchanyomi` | קיצור שו"ע, ערוך השולחן | |
| `dirshuamudyomi`, `dirshudafhalacha` | דרשו | |
| `pirkeiavotsummer` | פרקי אבות בשבתות הקיץ | |
| `tanyayomi` | תניא יומי (חב"ד) | |
| `dafweekly`, `perekyomi` | דף שבועי, פרק יומי | |

- מתחלף לפי **היום האזרחי** (לא בשקיעה).
- תוכן "הלכה יומית", "חוק לישראל", "היום יום" (חב"ד) **לא** נמצא ב-hebcal: צריך מקור תוכן (ספריא API, טקסט מקומי). הפרויקט luach-digitali בנה מאגר מקומי מספריא.
- דוגמה (30.11.2026): דף יומי ערכין י"ב; משנה נגעים ד:ה–ו; רמב"ם הל' שחיטה פ"ב; נ"ך יחזקאל כ"ו; ירושלמי סנהדרין מ"א.
