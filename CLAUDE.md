# CLAUDE.md: rules for working on Luach (לוח בית הכנסת)

**Who works here.** Two partners, Matan and Tomer, both push to `main`. The project is open source and **free for every shul**, with no ads ever. Its goal is to help shuls, not to sell.

**What to read first:**
1. [START-HERE.md](START-HERE.md): the idea and the mission.
2. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): the pieces and the flows.
3. [PROJECT-STATUS.md](PROJECT-STATUS.md): current work, open questions, decisions.

## Non-negotiable rules
1. **Halacha is the source of truth.**
   - Anything that touches Shabbat mode, the holy lock or what is shown on Shabbat must follow [docs/halacha/he/HALACHA.md](docs/halacha/he/HALACHA.md).
   - Never weaken the lock: 423 inside a window, 503 when the schedule is unknown, a window in force is never cut short.
   - In fixed Shabbat mode the DOM must not change during the window.
2. **Only true information, for today and this community.**
   - Follow [knowledge/18-display-rules.md](knowledge/18-display-rules.md): seasonal pairs are mutually exclusive, and only exceptions are shown.
   - **If unsure, don't show it.**
   - Think through calendar edge cases yourself before showing anything: Motzaei Shabbat, Yom Tov on Shabbat, Israel vs Diaspora, leap years, DST on a Friday.
3. **The engine is pure.**
   - `packages/engine` never reads the clock; every function receives the instant.
   - Every calculation change needs a test (`packages/engine/test`, `apps/web/test`).
   - Times are shown with the l'chumra rounding (`zmanText`, `fmtTimeRounded`): start times up, deadlines down.
4. **One contract, two servers.**
   - API or document changes go in `packages/contract`.
   - Then re-export the schemas: `npx tsx packages/contract/scripts/export-json-schema.ts`.
   - Keep both servers passing `packages/conformance`: Node in `npm test`; Kotlin per [apps/android/README.md](apps/android/README.md).
5. **No ads, and nothing commercial on holy days.** Donors and donation QR are hidden automatically; this must not become configurable.
6. **Hebrew UI text:**
   - geresh ׳ and gershayim ״, never ' or ".
   - Plain words for gabbaim, no technical terms.
   - RTL layouts.
7. **Record what you learn.**
   - A new trap goes into [knowledge/13-pitfalls.md](knowledge/13-pitfalls.md).
   - A halachic or product decision goes into the "החלטות" table in PROJECT-STATUS.md.

## Before you push (both partners push to main)
```powershell
git pull
npm test
npm run typecheck
npx tsc --noEmit -p apps/web
```
- CI runs the same checks on every push.
- If you can see the change on screen, check it in the browser:
  - `npm run dev -w @luach/web`, then `board.html?demo=1` (date-simulation buttons under ⚙);
  - for the full device flow, `npm run demo`.

## At the end of every work session
Update [PROJECT-STATUS.md](PROJECT-STATUS.md):
- a log line (date, who, what);
- move tasks between the "in progress", "next" and "done" sections;
- add new open halachic questions.

## Project skills (`.claude/skills/`)
- `shul-calendar-engine`: how the engine works and its traps.
- `shul-accuracy-check`: verify times and dates against external sources before trusting a change.
- `shul-board-builder`: building board screens and features.
- `shul-theme-designer`: adding themes and screens (tokens in `apps/web/src/themes.ts`).

## Housekeeping
- Commit with your GitHub **noreply** email; commit emails are public.
- Never commit secrets, `build/`, `dist/`, `.luach-data*`, or `local.properties`.
- Release asset names are fixed, because the guides link to `releases/latest/download/<name>`:
  - `LuachSetup.exe` (`npm run build:windows`);
  - `luach-tv.apk` (Gradle, see apps/android/README.md).
