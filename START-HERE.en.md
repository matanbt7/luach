# Luach (Shul Board): start here

> [עברית](START-HERE.md)

**In short:** a digital synagogue board, shown on a TV and managed from a phone.
- **What it shows:** Hebrew date, zmanim, prayer times, parsha and haftarah, changes in the tefillah, the Omer, Chanukah, messages, simchas and yahrzeits.
- **No internet needed:** everything is computed on the small device next to the TV.
- **On Shabbat and Yom Tov** it switches by itself to one fixed screen and accepts no changes at all.

![The board, classic layout](docs/images/board-classic.png)

## Mission
1. **Free for every shul**, now and later.
2. **No ads, ever.** Not on weekdays, certainly not on Shabbat.
3. **The goal is to help shuls**, not to build a business:
   - install it and teach gabbaim;
   - fix whatever is inaccurate;
   - help voluntarily, as needed.
4. **Halacha is the source of truth.** Every product decision is explained in the [halacha document](docs/halacha/he/HALACHA.md), and anything uncertain is not shown.
5. **Open source** ([GPL-3.0](LICENSE.md)): everyone is welcome to fix and improve it.

> **Legal note, honestly:** GPL lets anyone use the code, and also sell it. We cannot forbid selling, because the calendar engine (hebcal) requires this licence. The mission above is **our commitment**, not a legal restriction on others. GPL does require anyone who distributes a modified version to publish their source too. Where the zmanim code and the data come from, and under which licences: [CREDITS.md](CREDITS.md).

## What works today (v0.1.0)
| | |
|---|---|
| **Calendar engine** | Hebrew date, zmanim in 4 methods (GRA, Or HaChaim, Chazon Shamayim, Baal HaTanya), parsha and haftarah by nusach, tefillah changes, Omer, Chanukah, molad and Birkat HaChodesh. **Cross-checked against independent libraries and published luachot** (229 automated tests). |
| **Board** | 14 themes and two layouts ("classic", above, and "modern"). A screen rotates in only when it is true for today: Omer only during the count, Chanukah only on Chanukah. |
| **Shabbat and Yom Tov** | One fixed screen (or a slow rotation with a rav's approval), from before candle lighting until after Shabbat ends. The server refuses every change. |
| **Phone admin** | Scan the QR on the TV: no internet, no app. A setup wizard, then prayer times, messages, simchas, shiurim, yahrzeits, look, clock and backup. |
| **Install** | **Windows:** one file, `LuachSetup.exe`. **Android TV streamer:** an APK installed with Downloader. [Quick start (Hebrew)](docs/guides/00-hatchala-mehira.md) |
| **Download** | [Releases](https://github.com/matanbt7/luach/releases/latest) |

| Shabbat (fixed screen) | Omer | Chanukah |
|---|---|---|
| ![](docs/images/board-shabbat.png) | ![](docs/images/board-omer.png) | ![](docs/images/board-chanukah.png) |

## Rules we don't break
- **Only what is true today, for this community.** For example, never both "משיב הרוח" and "מוריד הטל"; only exceptions are shown ("אין אומרים תחנון"). The rules: [knowledge/18-display-rules.md](knowledge/18-display-rules.md).
- **If unsure, don't show.**
- **Shabbat:** the screen doesn't change, the board ignores keys, and the server refuses changes. The reasoning is in the [halacha document](docs/halacha/he/HALACHA.md); each community's rav has the final say ([rav approval sheet](docs/halacha/he/RAV-APPROVAL.md)).
- **Rounding l'chumra:** a time from which something is allowed (nightfall, end of Shabbat) rounds up; a deadline (end of Shema) rounds down.
- **Every calculation change comes with a test.**

## Where your eye is needed, Tomer
You know what a mispallel needs to see, and what makes it simple for a gabbai. Open questions:
1. **What is missing on the screen** for an ordinary shul? For example: daf shiur times, vatikin (netz), the members' kaddish and yahrzeit lists, a permanent memorial wall, notices for women.
2. **Wording of tefillah changes** per nusach: is every line correct, and where does it confuse? Wording: [knowledge/18](knowledge/18-display-rules.md); code: [tefillahDisplay.ts](packages/engine/src/tefillahDisplay.ts).
3. **The Shabbat screen:** what must be there, and what is unnecessary?
4. **The gabbai's experience:** the wizard and the phone tabs. What's unclear, and what takes too many taps?
5. **Minhagim missing from the settings**, and defaults that don't fit communities you know.
6. **Pilot:** which shuls will try it, and which rav will review the approval sheet?
7. **Open halachic questions:** listed in [PROJECT-STATUS.md](PROJECT-STATUS.md).

**Try it without installing anything:** run `npm run dev -w @luach/web` and open `http://localhost:5178/board.html?demo=1`. The ⚙ button has date-simulation buttons (Erev Chanukah, Seder night, Rosh Hashana...). On Windows you can also run `LuachSetup.exe` and manage it from your phone.

## Start developing
| Document | What's in it |
|---|---|
| [CONTRIBUTING.md](CONTRIBUTING.md) | Setup, commands, how we work together |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Architecture and flow diagrams |
| [PROJECT-STATUS.md](PROJECT-STATUS.md) | **The shared document:** done, next, decisions, log. Everyone updates it |
| [CLAUDE.md](CLAUDE.md) | Rules for working with Claude Code |
| [docs/guides/](docs/guides/README.md) | Guides for gabbaim and installers (Hebrew) |
| [knowledge/](knowledge/) | Knowledge base: halacha, minhagim, pitfalls, data (Hebrew) |
