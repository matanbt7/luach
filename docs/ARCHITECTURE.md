# Architecture

> **בעברית, בקצרה:** ליד כל טלוויזיה יש מכשיר (מחשב Windows או סטרימר Android). המכשיר מריץ **שרת קטן** ו**דפדפן במסך מלא** שמציג את הלוח. הטלפון של הגבאי מתחבר לאותו שרת ברשת המקומית, אחרי צימוד עם קוד QR, ומשנה **מסמכי הגדרות ותוכן**. הלוח מחשב הכל בעצמו עם **מנוע התאריכים**, ושולח לשרת את זמני השבתות. בשבת השרת **חוסם כל שינוי**. אין ענן ואין צורך באינטרנט. אותו קוד (TypeScript) רץ בכל המכשירים. רק השרת כתוב פעמיים: ב-Node ל-Windows, וב-Kotlin ל-Android. אותה סוויטת בדיקות מוודאת ששניהם מתנהגים בדיוק אותו דבר.

## 1. The pieces

```mermaid
flowchart LR
  subgraph DEVICE["Device next to the TV: Windows PC or Android TV streamer"]
    direction TB
    SRV["Device server, port 8770<br/>Windows: packages/server-node (Node, inside luach.exe)<br/>Android: apps/android/server (Kotlin)"]
    DOCS[("settings · content · wizard<br/>JSON documents + revisions<br/>tokens, holy schedule")]
    BOARD["Board page: board.html<br/>Edge kiosk / Android WebView"]
    SRV --- DOCS
    BOARD -- "HTTP + SSE on 127.0.0.1<br/>internal secret, board token" --> SRV
  end
  PHONE["Phone / PC: admin.html<br/>(served by the device)"] -- "LAN, Bearer token<br/>after QR pairing" --> SRV
  BOARD -. "computes everything with" .-> ENGINE["packages/engine<br/>Hebrew calendar, zmanim,<br/>tefillah display rules, holy windows"]
  PHONE -. "previews with" .-> ENGINE
```

- **One codebase for the UI.** `apps/web` builds `board.html` (TV) and `admin.html` (phone/PC). Both are served by the device itself, so nothing depends on the internet.
- **The device server is the single source of truth.** It stores the documents, pairs phones and enforces the Shabbat lock. It knows nothing about the calendar: the board tells it when Shabbat and Yom Tov are.
- **Two servers, one contract.** `packages/contract` (zod schemas + constants) defines the API. The Node server uses it directly; the Kotlin server uses the JSON Schemas exported from it (`packages/contract/schema`). `packages/conformance` runs the same 31 HTTP tests against both.

## 2. Flows

### First run: pairing and the setup wizard
```mermaid
sequenceDiagram
  participant TV as Board (TV)
  participant S as Device server
  participant P as Phone (admin.html)
  TV->>S: GET /internal/secret, POST /internal/token (loopback only)
  TV->>S: GET /api/docs/settings → 404 (not set up)
  TV->>S: POST /internal/holy-windows (wide schedule: location unknown)
  TV->>S: POST /internal/pair-code → {code, nonce}
  Note over TV: shows a QR (admin.html link carrying the nonce) + a 6-digit code
  P->>S: POST /api/pair {nonce} → token (stored on the phone)
  loop each wizard step
    P->>S: PUT /api/docs/wizard {step, draft}
    S-->>TV: SSE "wizard" → TV shows "continuing on the phone…"
  end
  P->>S: POST /api/docs:batch [settings, content, wizard done]
  S-->>TV: SSE "doc-changed" → TV renders the real board
  TV->>S: POST /internal/holy-windows (exact schedule, 120 days)
```

### Everyday change from the phone
```mermaid
sequenceDiagram
  participant P as Phone
  participant S as Device server
  participant TV as Board
  P->>S: PUT /api/docs/content (If-Match: rev)
  alt weekday
    S-->>P: 200 {rev+1}
    S-->>TV: SSE doc-changed → board re-reads and re-renders (≈1 s)
  else inside Shabbat / Yom Tov window
    S-->>P: 423 HOLY_LOCKED {until}
    Note over P: saved locally as "pending"
    S-->>P: SSE lock-changed (after the window)
    P->>S: PUT again → 200
  else someone else saved first
    S-->>P: 409 REV_CONFLICT → reload and retry
  end
```

### Inside the board: from documents to pixels
```mermaid
flowchart LR
  D["settings + content<br/>(from the server)"] --> M1["docsMap.ts<br/>configFromDocs()"]
  M1 --> M2["model.ts computeModel(now)<br/>calls packages/engine"]
  M2 --> SCR["screens.tsx / classic.tsx<br/>one screen at a time"]
  M2 --> HOLY{"inside a holy window?"}
  HOLY -- yes --> FROZEN["HolyScreen: computed from the window,<br/>never from 'now' → 0 DOM changes"]
  HOLY -- no --> ROT["rotation of screens that are<br/>true today (omer, chanukah…)"]
```
- `now` comes from one place: the device clock plus the offset a phone can correct (`POST /api/time`). The engine **never reads the clock**: every function takes the instant.
- The board recomputes once a minute. In fixed Shabbat mode the rendered values don't change, which was measured: 0 DOM mutations over a minute change and key presses.

## 3. Repository map
| Path | What |
|---|---|
| `packages/engine` | Calendar engine (TS): zmanim per method, Shabbat times, parsha/haftarah, Omer, Chanukah, molad, **tefillahDisplay** (what to show in the tefillah), **holyWindows** (Shabbat/YT runs), prayer times relative to zmanim. Pure functions, heavily tested. |
| `packages/contract` | API + document schemas (zod), defaults, migrations; `schema/` = exported JSON Schemas + `contract-meta.json` for Kotlin. |
| `packages/server-node` | Device server on Hono (Windows, dev). |
| `packages/conformance` | HTTP test suite every server must pass (`BASE_URL=...` to test another server). |
| `apps/web` | `board.html` (App.tsx, model.ts, screens.tsx, classic.tsx, themes.ts, tv.tsx, device.ts, docsMap.ts) and `admin.html` (src/admin/*: pairing, wizard, pages). |
| `apps/windows` | `service.ts` → `luach.exe`; `setup/` installer scripts; `scripts/build-windows-installer.mjs` → `dist/LuachSetup.exe`. |
| `apps/android` | `server/` Kotlin device server (JVM); `app/` Android TV shell (WebView, boot start, watchdog). |
| `apps/android-spike` | Phase-0 device test app (kept for device checks). |
| `data/` | Israeli cities (coordinates, elevation, candle-lighting custom), hillulot. |
| `knowledge/` | Research and rules (Hebrew): halacha of the screen, minhagim, **display rules (18)**, **pitfalls (13)**. |
| `docs/` | Halacha document + rav approval sheet, design, guides. |
| `lab/` | Reference engine and verification scripts (frozen; the differential test compares against it). |
| `.claude/skills/` | Project skills for Claude Code (calendar engine, accuracy check, board builder, theme designer). |

## 4. Accuracy and safety mechanisms
- **Engine verification.**
  - Golden values from published luachot.
  - A differential test against the lab reference.
  - Cross-checks against kosher-zmanim, pyluach/convertdate, the Or HaChaim tables and the mako candle table.
  - DST, Chromium-90 and 40-year invariants.
- **Display rules (`knowledge/18`).**
  - Seasonal pairs are mutually exclusive.
  - Only exceptions are shown, with "start" and 30-day reminders.
  - Per-day notes on multi-day Yom Tov runs.
- **Rounding.** `zmanText` / `fmtTimeRounded`: start times are rounded up and deadlines down. hebcal's havdalah is nearest-minute; we use `havdalahExact` rounded up.
- **Holy lock (server).**
  - 423 inside a window.
  - 503 if the schedule doesn't cover the next 24 h (fail closed).
  - A repost can't cut short a window in force.
  - Clock changes are refused into a window.
- **Clock sanity.** A streamer without a clock battery shows "יש לכוון את השעון" instead of wrong times.
- **Commercial content.** Donors and donation QR are hidden on holy days, and this can't be configured. There are no ads in the product at all.

## 5. Tests and builds
```powershell
npm test                         # all vitest suites (engine, contract, server, conformance on Node, web)
npm run typecheck                # engine, contract, server-node
npx tsc --noEmit -p apps/web     # web app types
npm run dev -w @luach/web        # board/admin dev server → http://localhost:5178/board.html?demo=1
npm run demo                     # real device flow on this PC (server + board) → http://127.0.0.1:8770/board.html
npm run build:windows            # dist/LuachSetup.exe (one-file installer, Node inside)
```
- **The Android APK and the Kotlin conformance run:** see [apps/android/README.md](../apps/android/README.md).
- **CI:** GitHub Actions runs the typechecks and all tests on every push to `main`.
