---
name: shul-accuracy-check
description: Verify that a synagogue board's calendar output is correct before release or after any change - rerun the cross-library verification (hebcal vs pyluach/convertdate/kosher-zmanim/first-principles molad), the engine's golden and 40-year invariant tests, and a date-by-date preview of the risky days; and the method for adding a test when implementing a new rule. Use after editing calendar/zmanim/tefillah code, before deploying the board, when a congregant reports a wrong time/parsha/haftarah, or "תבדוק שהלוח מדויק".
---

# Shul accuracy check

The lab lives in `lab/` (Node + a Python venv). Results of the last full run: `knowledge/verification-results.txt`.

## 1. Re-run everything
```powershell
cd lab; npm install; node dump-hebcal.mjs; .venv\Scripts\python -I verify.py; node dump-zmanim.mjs; node --test test-engine.mjs
```
If `.venv` is missing: `python -m venv .venv` then `.venv\Scripts\python -m pip install pyluach convertdate astral`.
Expected: verify.py prints `ALL CHECKS PASSED`; zmanim max diff ≈1 s (chatzot ≤ ~45 s by definition); tests 14/14 pass (incl. Kfar Saba + Beit She'an golden values vs karvenu (Or HaChaim) and mako).
City cross-checks: `node t-karvenu.mjs` (Or HaChaim profile vs karvenu, 30.11.2026) and `node t-mako.mjs` (38 cities vs mako's Shabbat table, 4.12.2026). Saved outputs live in `knowledge/data/*crosscheck*.txt`. For a new city, add its published luach values for one winter and one summer day as a golden test. Report any failure with its output, and don't paper over it.
After upgrading any `@hebcal/*` package, run this full set again (pin versions in the app).

## 2. Preview the risky days
```powershell
node lab/demo.mjs 2027-04-23T19:30 jerusalem
```
Cities in demo.mjs: `jerusalem` (Ashkenaz, 40 min, walled city), `telaviv` (Sefard), `newyork` (Diaspora). Check by eye: day vs night of 24 Kislev (al hanisim off/on), Dec 4/5 evening abroad (tal umatar), Shabbat Mevarchim (2-day RC, molad), Omer evening (next day's count), 14 vs 15 Adar in Jerusalem, Erev Pesach (no aneinu), 22 Tishrei (geshem from Musaf), Yom HaAtzmaut (minhag-dependent).

## 3. A wrong-output report from the shul
1. Reproduce with `demo.mjs` at the exact local time and the shul's config.
2. Decide which kind it is: (a) library data, so compare with pyluach / another luach; (b) our rule; (c) minhag difference (tachanun, hallel, yahrzeit Adar, haftarah RC Elul, candle-lighting minutes, visible sunrise); (d) config (il, tzid, nusach, coordinates, offsets) or device clock.
3. For (c)/(d) fix the setting or add an override, not code. For (b) write the failing test first, then fix.

## 4. Adding a new rule (house rule)
- First search hebcal's `.d.ts` / `@hebcal/learning` calendars. Don't re-implement what exists.
- If you must implement: add to `lab/shul-engine.mjs` with a source comment (SA siman / posek), then in `lab/test-engine.mjs` add **one golden case** (known date → known answer, from a printed luach or a reliable site) **and one invariant over 5770–5810 in both Israel and Diaspora** (e.g. "exactly 9 al-hanisim days", "tal umatar is one contiguous block"). The invariant test is what caught the Diaspora tal-umatar bug.
- Update the matching `knowledge/*.md` file and `knowledge/13-pitfalls.md` if it was a trap.

## 5. What automation can't confirm (ask the gabbai/rav)
Candle-lighting minutes for the city, havdalah method, visible-sunrise luach offsets (mountain horizon, e.g. Beit She'an), which zmanim method the community follows, Omer word (בעומר/לעומר), tachanun/hallel on new days, yahrzeit Adar custom, Sephardi haftarah on RC Elul Shabbat, whether rotating screens on Shabbat are allowed. Items marked ⚠️/❓ in `knowledge/16-minhagim-ashkenaz-sefard-chabad.md` need a rav's confirmation before they ship as defaults.
