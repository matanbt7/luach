---
name: shul-board-builder
description: Build the synagogue TV display board app ("לוח דיגיטלי לבית כנסת") end to end - rotating Hebrew RTL screens (clock, zmanim, prayer times, Shabbat, parsha/haftarah, Omer, Chanukah, Mevarchim, yahrzeits, messages, donors, learning), automatic Shabbat mode that is halachically careful, offline-first PWA/kiosk on Android TV or mini PC, gabbai admin from the phone, congregant mobile page, Pikud HaOref alerts. Use when designing, scaffolding, or adding screens/features to the board, or "תבנה לוח לבית כנסת / מסך זמנים / מסך לבית הכנסת".
---

# Shul board builder

All calendar data comes from the **shul-calendar-engine** skill (`lab/shul-engine.mjs`). This skill covers the app around it. Read `knowledge/01-products-and-features.md`, `10-halacha-of-the-screen.md` and `11-technical-architecture.md` first.

## Non-negotiables
1. **Local computation, offline-first.** The engine runs in the browser. Internet is only for gabbai content updates. Service worker caches app + pinned library versions; last settings stored locally; small red dot when offline. The board must keep working through Shabbat with no network.
2. **Clock and zone.** Compute in the shul's IANA zone (`Asia/Jerusalem`), recompute every minute, warn on screen if device clock drifts > 1 min from server time when online. Nightly reload 03:00, crash recovery, no screen sleep.
3. **Shabbat/Yom Tov mode is automatic** (enter shortly before candle lighting, exit after havdalah / Rabbeinu Tam per setting): no touch, no motion sensors, no sound, no remote publishing (queue until motzaei Shabbat), hide ads, donation QR, weather and other weekday content. Default to a **single fixed screen** (strict view: Rabbi E.S. Weiss); offer slow rotation only as a rav-approved setting. Pikud HaOref alerts still show (pikuach nefesh).
4. **Placement note in the setup guide**: lobby/entrance, not facing the congregation.
5. **Everything the gabbai must confirm is visible**: next to each relative prayer time show the computed time; at install, compare a week of zmanim to the rav's luach and set `zmanimOffsets`.
6. **Per-date overrides** for haftarah, prayer times and yahrzeit dates (minhag differences exist; see the engine skill).

## Screens (each with a show-condition and per-day-type duration)
| screen | show when |
|---|---|
| Main: clock, civil + Hebrew date (flips at sunset), parsha, next prayer countdown, today's tefillah changes | always |
| Zmanim (nearest highlighted) | always |
| Prayer times today + this Shabbat | always |
| Shabbat: candle lighting, havdalah, RT, parsha, haftarah by nusach, Shabbat titles | Thu–Shabbat, or always as a strip |
| Shabbat Mevarchim: "ראש חודש X יהיה ביום…", molad | the week before Mevarchim through Shabbat |
| Omer (big count + sefira; at night tonight's count) | 16 Nisan evening – Erev Shavuot |
| Chanukah: candles tonight | 24 Kislev evening – end of Chanukah |
| Fast: start/end times | the day before and during |
| Upcoming holidays (14 days) | when non-empty |
| Yahrzeits: today's ner neshama + next 30–45 days | when non-empty |
| Messages, ticker, classes, donors/parnas, birthdays, refuah shlema | when non-empty, hidden on Shabbat if commercial |
| Daily learning: daf yomi, mishna, rambam, halacha (content source needed) | always |
| Kiddush Levana window | from 3/7 days after molad until the end time, evenings |
| Hillula of the day / week (`knowledge/data/hillulot.json`) | Sefardi/Chassidic shuls, when non-empty |

## Data model (gabbai admin)
- Shul: name, lat/lon/elevation (pick a city from `knowledge/data/israel-cities.json` then refine to the shul's own coordinates), tzid, `il`, nusach, candle-lighting minutes, havdalah method, walled city, show modern Israeli days, tachanun/hallel minhag for new days.
- **Community profile** (Ashkenaz / Sefard-Edot / Chassidic / Chabad / Teiman) presets in one click: zmanim method (`gra`/`orHachaim`/`baalHatanya`), candle minutes, motzash, Omer word, Kiddush Levana 3/7 days, Selichot start, Pirkei Avot span, Birkat Kohanim note, haftarah nusach, Hashkava vs Yizkor, Chabad no-tachanun days, hillulot screen on/off. Each preset stays individually editable. Source table: `knowledge/16-minhagim-ashkenaz-sefard-chabad.md`.
- Screen footer always names the method ("זמנים לפי לוח אור החיים").
- "חתן בבית הכנסת" toggle (Sefardim: no tachanun during sheva brachot).
- Prayers: `{name, dayTypes[], time: fixed "06:30" | relative {zman, offsetMin, round:5, roundDir, weekFixed}}`. Day types: weekday, erev Shabbat, Shabbat, Rosh Chodesh, Chol HaMoed, erev chag, chag, fast, Chanukah, Tisha B'Av, Yamim Noraim; a special-day prayer replaces the same-named weekday prayer.
- People: deceased `{name, hebrewDateOfDeath | civilDate + afterSunset, overrideDate?}`, birthdays, refuah list.
- Content: messages with expiry, ticker lines, classes, donors, Torah thought. Mark each item `shabbatOk: bool`.
- Backup/restore to a JSON file; preview any date with `?date=YYYY-MM-DDTHH:mm`.

## Stack (pick the lightest that fits)
- Vite + React/TS (or plain HTML/JS like the open-source hamishmert board) as a PWA. Hebcal v6 is ESM-only.
- Sync: Supabase/Firebase for live phone admin, or a local `settings.json` for fully offline installs.
- TV: Android TV / Fire TV + Fully Kiosk Browser (auto-start, reload on reconnect, keep screen on) or mini PC with Chrome `--kiosk` / Electron.
- Design: `<html dir="rtl" lang="he">`, large readable Hebrew fonts (Frank Ruhl Libre, Heebo, Assistant), 16:9, high contrast, seasonal themes (subdued during Bein HaMetzarim), ≥40px body text for a 55" screen viewed across a room.
- Congregant page `/m`: today's times + "send to WhatsApp" image (kosher phones).

## Pikud HaOref (Israel only)
Unofficial `https://www.oref.org.il/WarningMessages/alert/alerts.json`, geo-blocked outside Israel, may change without notice. Poll from an Israeli IP (shul network or an Israeli proxy), filter to the shul's locality, red ribbon on all screens. Test from Israel before relying on it. Details in `knowledge/11-technical-architecture.md`.

## Before showing it to the shul
Run the **shul-accuracy-check** skill; preview at least: an ordinary weekday, Friday before candle lighting, Shabbat afternoon, motzaei Shabbat, a Shabbat Mevarchim, an Omer evening, Chanukah evening, a fast day, Purim (and Shushan Purim in Jerusalem), Erev Pesach, Yom HaAtzmaut.
