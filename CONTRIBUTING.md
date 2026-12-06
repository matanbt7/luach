# איך עובדים על הפרויקט · How we work

> עברית קודם, [English below](#english).

## התקנה (פעם אחת)
1. **Node.js 22 ומעלה** ([nodejs.org](https://nodejs.org)) ו-**git**.
2. ```powershell
   git clone https://github.com/matanbt7/luach.git
   ```
3. ```powershell
   cd luach
   ```
4. ```powershell
   npm install
   ```
5. ```powershell
   npm test
   ```
   הבדיקות לוקחות כדקה. כל הבדיקות צריכות לעבור.

**לראות את הלוח:**
- **בלי שרת:** `npm run dev -w @luach/web`, ואז `http://localhost:5178/board.html?demo=1`. ב-⚙ אפשר להחליף עיר, נוסח ועיצוב, ולהדמות תאריכים.
- **התהליך המלא, עם טלפון:** `npm run demo`. בפעם הראשונה מופיע מסך QR, ובטלפון נפתח `admin.html`.

## איך עובדים יחד
- **שנינו דוחפים ישר ל-`main`.** לכן, **לפני כל push:**
  ```powershell
  npm test
  ```
  ```powershell
  npm run typecheck
  ```
  ```powershell
  npx tsc --noEmit -p apps/web
  ```
- **לפני שמתחילים לעבוד:** `git pull`, כדי לא לדרוס עבודה של השני.
- **GitHub Actions** מריץ את כל הבדיקות אחרי כל push. אם משהו נשבר, מקבלים מייל: מתקנים מיד, או מחזירים את השינוי (`git revert`).
- **commits קטנים** עם תיאור ברור של *מה ולמה*.
- **אחרי כל סשן עבודה** מעדכנים את **[PROJECT-STATUS.md](PROJECT-STATUS.md)**:
  - שורה ביומן (תאריך, שם, מה השתנה);
  - מה עבר ל"בוצע";
  - כל החלטה חדשה.

## כללים לשינויים
| נוגעים ב... | חובה |
|---|---|
| **חישוב** (זמנים, תאריכים, מה מוצג בתפילה) | בדיקה ב-`packages/engine/test` או ב-`apps/web/test`. אם משהו לא ודאי, **לא מציגים** ופותחים שאלה ב-PROJECT-STATUS. |
| **מה מופיע על המסך** | לעבור על [knowledge/18-display-rules.md](knowledge/18-display-rules.md), ולבדוק בהדמיה גם ערב חג, שבת וחנוכה. |
| **שבת וחג** (מצב שבת, נעילה) | לעדכן את [מסמך ההלכה](docs/halacha/he/HALACHA.md), ולהריץ את בדיקות ה-conformance. **אסור להחליש** את הנעילה. |
| **ה-API או המסמכים** (`packages/contract`) | לייצא את הסכמות מחדש, ולהריץ את ה-conformance גם מול שרת ה-Kotlin ([apps/android/README.md](apps/android/README.md)). |
| **טקסט בעברית** | גרש ׳ וגרשיים ״, לא ' ו-". בלי מונחים טכניים למשתמש. |
| **מלכודת חדשה שמצאנו** | להוסיף ל-[knowledge/13-pitfalls.md](knowledge/13-pitfalls.md). |

## פרטיות ב-commits
- **המייל שמופיע ב-commit הוא ציבורי.** כדי להסתיר אותו, מגדירים את הכתובת החסויה של GitHub, רק לפרויקט הזה:
  ```powershell
  git config user.email "<ID>+<username>@users.noreply.github.com"
  ```
- **איפה מוצאים את הכתובת:** GitHub > Settings > Emails.
- **לא מכניסים למאגר:** סיסמאות, מפתחות, `.env`, קבצי build (`build/`, `dist/`). כולם כבר ב-`.gitignore`.

## בנייה להפצה
| מה | פקודה |
|---|---|
| מתקין Windows | `npm run build:windows`. הקובץ נוצר ב-`dist/LuachSetup.exe` |
| APK לסטרימר | [apps/android/README.md](apps/android/README.md) |
| גרסה חדשה ב-GitHub | `gh release create vX.Y.Z build/release/luach-tv.apk build/release/LuachSetup.exe`. **שמות הקבצים קבועים**, כי הקישורים במדריכים מצביעים עליהם |

---

<a id="english"></a>
## English

### Setup
1. **Install** Node.js 22+ and git.
2. **Clone and test:**
   - `git clone https://github.com/matanbt7/luach.git`
   - `cd luach`
   - `npm install`
   - `npm test` (about a minute; everything must pass).

### See the board
- **No server:** `npm run dev -w @luach/web`, then open `http://localhost:5178/board.html?demo=1`.
- **The real device flow:** `npm run demo`.

### Working together
- **Both of us push directly to `main`.** Before every push, run:
  - `npm test`
  - `npm run typecheck`
  - `npx tsc --noEmit -p apps/web`
- **Before starting:** `git pull`.
- **CI:** GitHub Actions runs every test on each push. If it goes red, fix it right away or `git revert`.
- **After each work session,** update [PROJECT-STATUS.md](PROJECT-STATUS.md):
  - add a log line;
  - move finished items;
  - record any decision.

### Rules for changes
- **Calculations:** a calculation change needs a test. If unsure, don't show it, and open a question in PROJECT-STATUS.
- **What the screen shows:** follows [knowledge/18](knowledge/18-display-rules.md).
- **Shabbat behaviour:**
  - it follows the [halacha document](docs/halacha/he/HALACHA.md);
  - it is never weakened;
  - the conformance tests must pass.
- **Contract changes:** re-export the schemas, and run conformance against both servers.
- **Hebrew UI text:** use ׳ and ״, and no technical jargon for users.

### Privacy
- Commit emails are public. Use your GitHub noreply address, for this repo only.
- Never commit secrets or build output.
