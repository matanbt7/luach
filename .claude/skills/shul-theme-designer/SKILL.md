---
name: shul-theme-designer
description: Create a new visual theme (ערכת עיצוב) for the synagogue display board, or a new rotating screen type, so it works across every screen and every theme - bright traditional styles (gold frames, parochet, arches, marble, wood, Jerusalem stone, techelet) as a token set plus an optional ornament layer, checked for TV readability, contrast and Shabbat rules. Use when asked "תוסיף עיצוב / ערכה חדשה / עוד עיצובים / מסך חדש", for holiday themes (Rosh Hashana, Sukkot, Pesach, Chanukah, Bein HaMetzarim), or when porting themes into the app code.
---

# Shul theme designer

## The model (do not break it)
- **One board component × N themes × M screens.** A theme is ONLY a token object + an optional ornament layer (SVG/CSS or a background image). Screens never hard-code colors or fonts; they read tokens.
- Source of truth for the current 10 themes and 13 screens: `docs/design/reference/Board.dc.html` (also live on the design canvas https://claude.ai/artifact/9bTeHzbbYmYxCv6bEA69FJ, file `project/Board.dc.html`). Spec and the list of what's missing: `docs/design/THEMES.md`. In the app the same tokens live in `apps/web/src/themes.ts` (ornaments: `apps/web/src/ornaments.tsx`). Keep them in sync.

## Direction the user approved (30.11.2026)
**Bright, festive, traditional**: gold or silver frames, parochet curtains, arches, columns, marble, Jerusalem stone, wood and parchment, techelet stripes, olive branches, all in the spirit of Israeli shul boards (e.g. cleversign.co.il). **The dark, minimal, "technical" look was rejected. Do not propose it again** except as one optional "modern" theme.

## Token schema (every theme must define or inherit from `base`)
`label, bg, ornament, frame, frameW, panel, panelR, sideR, sideTop, archR, text, muted, bgMuted, nameColor, accent, hBg, hFg, hBorder, hR, rowLine, hiBg, centerBg, centerFg, centerMuted, msgBg, msgFg, msgTitle, ribbonBg, ribbonFg, sep, title, tW, body, num, pad, shadow`
- `bgMuted`/`nameColor` are for text drawn directly on `bg`. On dark backgrounds (malchut, kesef) they must be light.
- `pad` must clear the ornament (curtains need ~250px on the sides and ~150px on top; columns ~210px on the sides).
- `ornament`: one of `curtains | valance | skyline | woodframe | columns | tallit | olive | bigarch | none`, or a new one you add as an `<sc-if>` SVG layer, or a background image URL (an uploaded asset, licensed art only).

## Data in mockups
All calendar data in Board comes from engine-generated **scenarios** (`scenario` prop: winter / chanukah / omer; `docs/design/reference/scenarios.json`, `lab/gen-scenarios.ts`). Never type calendar values by hand, never mix dates between screens that rotate together, and only rotate screens that are true for the scenario (no Omer screen in Kislev). See `knowledge/18-display-rules.md`.

## Checklist for a new theme
1. Add the token object to `THEMES` in `Board.dc.html` (and to `apps/web/src/themes.ts` + `THEME_IDS`), plus its id to the `theme` enum props in Board, Screens and Preview, and a card in Themes.
2. Render **all 13 screens** in it (the Screens artboard has a `theme` tweak) and fix any overflow. Hebrew text must not wrap badly. Names can be long: test with 30-letter names.
3. **Readability from 3–6 m:** body ≥ 30px on the 1920×1080 stage, ≥ 22px for footnotes only; numbers use the `num` font (tabular). Contrast ≥ 4.5:1 for text on `panel`, `centerBg`, `ribbonBg` and `bg` (where text sits on it). Check gold text on cream carefully: it often fails.
4. **Overscan:** nothing important in the outer 5% of the frame.
5. **Shabbat:** the theme must also work on the fixed Shabbat screen. No animation, no clock if the community chose so, no donation/ads screen (board-core filters them anyway).
6. **Kavod beit knesset:** no images of people, no flashy animation, no commercial logos. Holiday themes stay dignified. Bein HaMetzarim/Tisha B'Av use a subdued palette.
7. Fonts: Hebrew Google Fonts only (Frank Ruhl Libre, Suez One, David Libre, Heebo, Rubik, Assistant, Noto Serif Hebrew, Secular One…). Self-host in the app (offline!).
8. Update the table in `docs/design/THEMES.md`.

## A new screen type
Add an `<sc-if value="{{s.<id>}}">` block in Board using only tokens, add its id to the `screen` enum and the lists in Screens and Preview, and document in THEMES.md: when it shows (`showWhen`), whether it's `holySafe`, and its data source (engine function or gabbai content). Calendar data must come from the engine (shul-calendar-engine skill), never typed into the screen.

## Ideas backlog (from the market and the user)
Holiday themes (ראש השנה, סוכות, חנוכה, פורים, פסח, שבועות, ירושלים/יום העצמאות), Bein HaMetzarim, summer/winter, community-color themes, portrait (1080×1920) layouts, illustrated backgrounds (candles, sefarim, aron kodesh, Kotel). Screens: fast day, Kiddush Levana, hillula of the day, refuah shlema, permanent memorial wall (לוח זיכרון), QR-to-phone.
