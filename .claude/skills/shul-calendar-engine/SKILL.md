---
name: shul-calendar-engine
description: Compute every piece of Jewish-calendar data a synagogue display board ("לוח בית כנסת") shows, correctly - Hebrew date that flips at sunset, zmanim, candle lighting/havdalah, parsha and haftarah by nusach, special Shabbatot, Shabbat Mevarchim announcement and molad, Omer, Chanukah candles, fasts, tefillah additions (mashiv haruach, tal umatar, yaaleh veyavo, al hanisim, aneinu, hallel, tachanun), daily learning, yahrzeits, Kiddush Levana. Use whenever writing or changing code that produces any of these, or answering "what is the parsha/haftarah/zman/omer on date X", "זמני היום", "פרשת השבוע", "ברכת החודש", "ספירת העומר".
---

# Shul calendar engine

Accuracy is the product. A wrong haftarah or omer count on the shul screen is a real failure. So:

1. **Never hand-roll calendar math.** Use `@hebcal/core` (+ `@hebcal/leyning`, `@hebcal/learning`). It was cross-checked in this project with zero mismatches against independent implementations (91,676 dates, 26,198 Shabbat parshiyot IL+diaspora, 2,486 molads, 5,829 fast/Yom Tov days, zmanim within 1 second vs kosher-zmanim). Details: `knowledge/12-verification.md`.
2. **Start from the reference engine** `lab/shul-engine.mjs` (copy it into the app's engine folder). It already encodes the rules hebcal does not cover and the fixes for the traps below. Run `node --test lab/test-engine.mjs` after any change.
3. **Rules not covered by a library** must get a golden test AND a 40-year invariant test (see the shul-accuracy-check skill).

## Library setup
- `npm i @hebcal/core @hebcal/leyning @hebcal/learning`: versions verified here: core 6.17.0, leyning 10.1.1, learning 6.13.2. v6 is **ESM-only, Node >= 22**. In the browser use a bundler or a pinned jsDelivr ESM URL. Never an unpinned CDN.
- The `.d.ts` files in `node_modules/@hebcal/*/dist/esm/` are the authoritative API; read them before guessing a signature.
- `months`: NISAN=1 … ELUL=6, TISHREI=7 … SHVAT=11, ADAR_I=12 (also plain Adar), ADAR_II=13. There is no `months.ADAR`.

## Engine API (lab/shul-engine.mjs)
| function | returns |
|---|---|
| `boardData(now, cfg)` | everything for the screen in one object |
| `effectiveHebrewDate(now, cfg)` | `{hd, civilHd, afterSwitch, civil}`: hd flips at sunset (or tzeit) |
| `zmanimFor(civil, cfg, {keys, offsets})` | 15 zmanim with Hebrew labels; `offsets` (minutes) align to the rav's luach |
| `shabbatReading(sat, cfg)` | parsha, reading name, Torah summary, haftarah by nusach (+ Ashkenaz/Sefard), reason |
| `shabbatTimes(sat, cfg)` | candle lighting, havdalah, Rabbeinu Tam |
| `shabbatTitles(sat, cfg)` | שקלים/זכור/…/שבת חנוכה/שבת ר"ח/מחר חודש/שבת חוה"מ |
| `mevarchim(sat, cfg)` | `announcement` ("ראש חודש טבת יהיה ביום חמישי וביום שישי"), `molad.short`, `molad.traditional` |
| `omerFor(hd, nusach)` | day, text (בעומר for Ashkenaz / לעומר otherwise), sefira |
| `tefillah(hd, cfg)` | mashivHaruach (+Musaf note), talUmatar, yaalehVeyavo, alHanisim, aneinu, hallel, tachanun, minhagDependent |
| `chanukahDay(hd)`, `chanukahCandlesTonight(civilHd)` | 1–8 or null |
| `learning(civilHd, il)` | daf yomi, mishna yomit, rambam, nach, yerushalmi, tehillim, pirkei avot, chofetz chaim |
| `yahrzeitThisYear(deathHd, hyear)`, `kiddushLevana(hd)` | |

`cfg = {latitude, longitude, elevation?, tzid, il, cityName?, nusach: 'ashkenaz'|'sefard'|'edot'|'chabad'|'teiman', zmanimProfile?: 'gra'|'orHachaim'|'chazonShamayim'|'baalHatanya', omerWord?: 'לעומר'|'בעומר', candleLightingMins?, havdalahMins?|havdalahDeg?, walledCity?, hebrewDaySwitch?: 'sunset'|'tzeit', useElevation?, zmanimOffsets?, showModern?}`

## Zmanim method by community (`lab/zmanim-profiles.mjs`, `knowledge/14-…`)
- `gra`: hebcal defaults (16.1° / 11.5° / 8.5°, MGA 72 fixed). Typical Ashkenaz.
- `orHachaim`: Sefardim / Rav Ovadia (לוח אור החיים): seasonal minutes. Alot −72 zm, misheyakir −66 zm, MGA day alot→sunset+72 zm, tzeit +13.5 zm, RT +72 zm, plag = tzeit − 1.25 GRA h, mincha gedola = chatzot + max(30, 30 zm), motzash sunset + 30, candles 20. **Verified vs karvenu.co.il in Kfar Saba and Beit She'an: 14 zmanim ≤ 0.5 min (with `useElevation`).**
- `chazonShamayim`: 16.013° / 11.5° / MGA 19.75° / tzeit 4.9° / motzash 8.5° / candles 30.
- `baalHatanya`: Chabad per chabad.org: day 1.583°→1.583°, alot 16.9°, misheyakir 10.2°, tzeit 6°, motzash 8.5°, candles 18; disputed within Chabad, so keep switchable.
- Default the profile from the shul's nusach, and always show the method name on screen.

## Israeli cities
- `knowledge/data/israel-cities.json`: 85 localities with geonameid, lat/lon, **elevation**, mako-observed candle minutes. Prefer the shul's own coordinates.
- Observed candle-lighting customs (mako table, 38 cities): Jerusalem 40; Haifa + Krayot + Nesher 30; Modiin Illit ~27; Bnei Brak ~22; Elad ~20; everywhere else 18 (Kfar Saba, Beit She'an...). Hebcal and Or HaChaim say 20. **There is no safe default: the gabbai chooses.** Shabbat exit in that table = 8.5°, RT = sunset + 72 (both matched ≤ 1 min).

## Display rules (what the SCREEN shows) — `knowledge/18-display-rules.md`, `tefillahDisplay(hd, cfg)`
The user's core requirement: **only today's truth for this community, nothing confusing.**
- Never both members of a seasonal pair (משיב הרוח / מוריד הטל; טל ומטר / ברכה). Ashkenaz in the diaspora shows nothing for gevurot in summer.
- Exceptions only: "אין אומרים תחנון", never "אומרים תחנון". No Birkat-HaShanim item on Shabbat/Yom Tov.
- Transitions: "במוסף מתחילים לומר..." on the day; "הערב בערבית מתחילים..." the day before; if that evening is Motzaei Shabbat, announce "במוצאי שבת" on Friday too (first weekday Amidah decides). 30-day reminders after each change (SA 114:8-9).
- Unsure / minhag-dependent / unverified wording → don't show it (Lamnatzeach, Tzidkatcha, Av HaRachamim, Sefardi Hallel bracha are deliberately NOT shown yet).
- Every demo/mockup = ONE coherent scenario (date+time+place+nusach) generated by the engine (`lab/gen-scenarios.ts`); never mix dates across screens that rotate together.

## The traps (each one was a real bug or a real hebcal quirk found here)
- **Rounding to the minute (l'chumra).** `fmtTime` drops seconds. A time FROM which something is allowed (dawn, tallit, sunrise, mincha, plag, nightfall, end of Shabbat) must be shown rounded UP: `zmanText(key, time, tzid)` / `fmtTimeRounded(t, tzid, 'up')`. hebcal's `havdalah` is rounded to the NEAREST minute (up to 30 s early): show `shabbatTimes().havdalahExact` rounded up. Tested over a full year (`test/display-rounding.test.ts`).
- **Yom Tov / multi-day runs on screen**: tefillah changes per day, exit label by the LAST day, no ya'aleh veyavo reminder on Yom Tov itself, Rosh Hashana/Yom Kippur greeting, no "ובברכת המזון" on Yom Kippur. Full list: `knowledge/13-pitfalls.md` (2026-11-30, app build).
- **Hebrew day starts at night.** Omer, yaaleh veyavo, al hanisim, hallel, tachanun and yahrzeit use the *effective* Hebrew date (after sunset → next day). Daily learning follows the civil day.
- **hebcal's evening-labelled events**: `Chanukah: 1 Candle` sits on 24 Kislev (the lighting evening); `Erev X` and `Candle lighting` sit on the civil day. Do not infer "it is Chanukah" from them; compute from 25 Kislev.
- **Tal uMatar in the Diaspora**: maariv of Dec 4, or Dec 5 when the *next* civil year is a leap year (valid 1900–2099), anchored to the civil year of that Hebrew year's Tishrei, never `hd.greg().getFullYear()` (that bug dropped it in Jan–Mar). Israel: from maariv of 7 Cheshvan. Both until mincha of 14 Nisan.
- **Mashiv HaRuach**: 22 Tishrei Musaf → 15 Nisan Musaf; show the Musaf note on those two days.
- **Aneinu**: not on Ta'anit Bechorot (hebcal flags it MINOR_FAST).
- **Purim**: Adar II in a leap year; Jerusalem (`walledCity`) on 15 Adar; Purim Katan gets no al hanisim.
- **Tachanun `allCongs:false`** and Hallel on Yom HaAtzmaut/Yom Yerushalayim are minhag-dependent: show "לפי מנהג המקום" or the shul's setting, never a bare yes.
- **Molad** is traditional Jerusalem time: display as computed, never shift for DST. Civil 22:27 Monday = "ליל שלישי"; say so unambiguously. `getInstant()` is the real instant (~21 min before Israel standard time) and is what Kiddush Levana deadlines use.
- **Rosh Chodesh is 2 days** when the previous month has 30 days.
- **No Mevarchim for Tishrei.** hebcal handles it; don't add one.
- **Haftarah by nusach**: `ley.haftara` (Ashkenaz) vs `ley.sephardic` (when different) vs chabad. **Known gap:** RC Elul on Shabbat (next: 11 Aug 2029): Sephardim (Beit Yosef) read "עניה סוערה"; hebcal gives "השמים כסאי" to all. Always provide a per-Shabbat manual haftarah override.
- **Israel vs Diaspora** (`il`) changes Yom Tov sheni and splits the parsha for weeks (5787: from 7 Sivan until Chukat-Balak). Set it from the shul's location, never a default.
- **Hebrew text**: use locale `he-x-NoNikud` for display. `ley.name.he` is always vocalized; stripping nikud from "חֹל" gives the wrong "חל". hebcal's `he` molad string contains a stray cantillation mark and the nidcheh label has broken RTL parentheses. Numerals: ט״ו/ט״ז, geresh ׳ and gershayim ״ (U+05F3/U+05F4).
- **Time zone**: compute in `cfg.tzid` with `Intl.DateTimeFormat({timeZone})`; never rely on the device's zone. HDate reads a Date's *local* Y/M/D: build it from the shul-zone civil date.
- **Candle-lighting minutes**: verified defaults only: 18 abroad, 20 Israel, 40 Jerusalem, 30 Haifa/Zichron Yaakov. Any other city: ask the rav; never guess.
- **hebcal silently replaces `candleLightingMins: 18` in Israel** with 20 (or with 40/30, but only when the city name is exactly 'Jerusalem'/'Haifa' or matches by geonameid, so a Hebrew name gets 20!). The engine recomputes pre-sunset lighting itself with `sunsetOffset(-mins, true)`. Keep that.
- **Negative elevation throws** in hebcal (`elevation -120 must be zero or positive`): Beit She'an, Tiberias, Dead Sea. Use `safeElevation()` (0), as the published luach sites do. Geonames returns no elevation there.
- **Mountain horizon** (Beit She'an under Gilboa/Gilead, valleys): visible sunrise/sunset differ from computed values, and no site checked corrects for it. hebcal supports `z.visibleSunrise(horizonProfile)` (Keller & Hall / Chai Tables method); the profile must come from DEM data.
- **Omer final word** is a setting (`omerWord`), not tied to nusach: Shulchan Aruch writes בעומר, Mishna Berura 489:8 says most poskim use לעומר (lechatchila only).
- **Minhag tables** (tachanun days for Chabad, Kiddush Levana 3/7 days, Selichot start, Pirkei Avot span, Birkat Kohanim, Yizkor/Hashkava, Rav Ovadia on Yom HaAtzmaut): `knowledge/16-minhagim-ashkenaz-sefard-chabad.md`. Hillulot list: `knowledge/data/hillulot.json` (hebcal maps 'Adar' to Adar II in a leap year).
- **Chatzot** differs by up to 43 s between hebcal (solar transit) and kosher-zmanim (midpoint). Pick one and document it.
- **Rounding**: "not later than" times round down; "not before" times round up; a week-fixed "X min before sunset" uses the earliest sunset of the week.
- **Yahrzeit**: hebcal follows Ashkenazi rules (death in plain Adar → Adar I in a leap year; 30 Cheshvan/Kislev edge cases). Sefardim use Adar II, many Ashkenazim keep both: store an optional per-family override. From a civil date you must know if death was after sunset.
- **Zmanim vs the local luach**: hebcal gives sea-level/elevation sunrise, while many Israeli luachot use visible (topographic) sunrise. Compare one week with the rav's luach at install; use `zmanimOffsets`.

## Knowledge base (read the relevant file before implementing)
`knowledge/02-hebrew-calendar.md` · `03-zmanim.md` · `04-torah-reading-haftarah.md` · `05-tefillah-changes.md` · `06-rosh-chodesh-molad-kiddush-levana.md` · `07-omer-chanukah-purim-fasts.md` · `08-yahrzeit-memorial.md` · `09-daily-learning.md` · `13-pitfalls.md` · `14-zmanim-methods-by-community.md` · `15-israel-cities.md` · `16-minhagim-ashkenaz-sefard-chabad.md` · `17-hillulot.md` · `examples-kfar-saba-beit-shean.md`

## Quick checks
```powershell
node lab/demo.mjs 2027-04-23T19:30 jerusalem
```
```powershell
node --test lab/test-engine.mjs
```
