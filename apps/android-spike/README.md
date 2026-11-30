# Luach TV Spike (Phase 0) – Android TV

> **סטטוס: הקוד לא נבנה ולא נבדק.** הוא נכתב על מחשב בלי JDK ובלי Android SDK.
> הבנייה הראשונה צריכה לקרות ב-Android Studio. סביר שיהיו תיקוני קומפילציה קטנים.
>
> **Status: UNBUILT / UNTESTED.** Written on a machine with no JDK/Android SDK. Expect small
> compile fixes on the first Android Studio build. The web pages (`assets/www`) were checked
> in a desktop browser against a mock API. The QR encoder was checked with a decode
> round-trip in Node. Nothing has run on a device yet.

זהו **ספייק לזריקה**, לא מוצר. המטרה: למדוד את המציאות על מכשירי טלוויזיה אמיתיים לפני
שמתחייבים לארכיטקטורה.

This is a **throwaway spike**, not production code. It has no auth and no TLS. WebView remote
debugging is on. Run it only on a trusted LAN.

---

## מה הספייק מודד / What it measures

| # | שאלה | איפה רואים את התשובה |
|---|------|----------------------|
| 1 | גרסת WebView (חבילה + גרסה) | הלוח, `/api/info` → `webview`, אירוע `webview-provider`, logcat |
| 2 | בדיקה עצמית של המנוע עוברת בתוך ה-WebView | `selftest.html` → `/api/selftest-result`, מוצג בלוח ובטלפון |
| 3 | טלפון → טלוויזיה ברשת המקומית דרך QR | סריקת ה-QR בלוח → `phone.html` נטען, זמן תגובה, SSE חי |
| 4 | עלייה אוטומטית אחרי הדלקה | אירוע `boot` ואחריו `activity-from-boot` (בלי האירוע השני = נחסם) |
| 5 | המסך נשאר דולק 12 שעות | מונה הדופק בלוח, אין אירועי `watchdog-reload`, בדיקה בעין |
| 6 | השעון אחרי ניתוק חשמל בלי אינטרנט (יש RTC?) | `process-start.detail.clockWentBackwards / yearLooksWrong`, סטייה בדף הטלפון |
| 7 | התאוששות אחרי עדכון / התקנה מחדש | `package-replaced` ואחריו `activity-from-package-replaced`, הלוח חוזר לבד |

The architecture under test (already decided):

```
 TV box (Android)                                   Phone (same LAN)
 ┌──────────────────────────────────────────┐
 │ SpikeApp ─ DeviceServer (NanoHTTPD)      │◄──── http://<LAN-IP>:8770/phone.html
 │            0.0.0.0:8770 (fallback ..8779)│        (QR shown on the board)
 │                 ▲                        │
 │ MainActivity    │ http://127.0.0.1:8770/board.html
 │  └ fullscreen WebView ──────────────────┘│
 │ BootReceiver (BOOT_COMPLETED, MY_PACKAGE_REPLACED, QUICKBOOT_POWERON)
 └──────────────────────────────────────────┘
```

## Project layout

```
apps/android-spike/
  settings.gradle.kts, build.gradle.kts, gradle.properties
  gradle/wrapper/gradle-wrapper.properties    (Gradle 8.9; wrapper JAR/scripts NOT included)
  app/build.gradle.kts, app/proguard-rules.pro
  app/src/main/AndroidManifest.xml
  app/src/main/res/{drawable/banner.xml, drawable/ic_launcher.xml, values/*, xml/network_security_config.xml}
  app/src/main/java/org/luach/tv/spike/
    SpikeApp.kt       Application: starts the server; EventLog (events.jsonl); ClockProbe (RTC test)
    DeviceServer.kt   NanoHTTPD server: static assets + JSON API + SSE; buildInfo()
    MainActivity.kt   fullscreen WebView, Back→tv-back, renderer-crash recovery, heartbeat watchdog
    BootReceiver.kt   boot / package-replaced autostart, logs the overlay permission
    LanAddress.kt     IPv4 site-local addresses (Wi-Fi/Ethernet) + NetworkCallback
    DiagActivity.kt   native diagnostics screen + HOME alias toggle (HomeAlias)
    Heartbeat.kt      last heartbeat from the board (loopback only)
    WebViewInfo.kt    WebView.getCurrentWebViewPackage()
  app/src/main/assets/www/
    index.html  board.html  selftest.html  phone.html
    common.js   spike.css   qr.js (MIT QR encoder)   selftest-bundle.example.js
```

Stack: minSdk 28, target/compileSdk 35, AGP 8.5.2, Kotlin 1.9.24, JDK 17.
Dependencies: `androidx.core:core-ktx` and `org.nanohttpd:nanohttpd:2.3.1`. There is no Google
Play services and no Firebase, so the app runs on Fire OS and on plain AOSP.

---

## Build

### Android Studio (recommended)
1. Install Android Studio (Koala 2024.1 or newer) with Android SDK 35. Studio bundles JDK 17.
2. **File → Open** → `apps/android-spike`. Gradle sync downloads Gradle 8.9 using
   `gradle/wrapper/gradle-wrapper.properties`.
3. **Build → Build App Bundle(s) / APK(s) → Build APK(s)**.
4. Output: `app/build/outputs/apk/debug/app-debug.apk`.

### Command line
The wrapper JAR and the `gradlew` scripts could not be generated here, because there is no
Gradle on this machine. Create them once:

```bash
cd apps/android-spike
gradle wrapper --gradle-version 8.9      # needs a locally installed Gradle (any 8.x)
./gradlew assembleDebug                  # Windows: gradlew.bat assembleDebug
```

Set `ANDROID_HOME`, or add `local.properties` with `sdk.dir=...`, and use JDK 17.

### Building an "update" for the recovery test
```bash
./gradlew assembleDebug -PspikeVersionCode=2 -PspikeVersionName=0.1.1-spike
```

---

## Install

### adb (all devices)
1. Turn on developer options. Go to **Settings → (System / Device Preferences) → About → Build**
   and click it 7×. On Fire TV, go to **Settings → My Fire TV → About** and click the device
   name 7×.
2. Turn on **USB/ADB debugging** (on Google TV Streamer / Android 14: **Wireless debugging**).
3. Connect over the network:
   ```bash
   adb connect <tv-ip>:5555          # older devices / Fire TV
   adb pair <tv-ip>:<pair-port>      # Android 14 wireless debugging, then adb connect <ip>:<port>
   adb install -r app/build/outputs/apk/debug/app-debug.apk
   ```

### Fire TV with "Downloader" (no PC cable needed)
1. Install **Downloader** (by AFTVnews) from the Amazon Appstore.
2. Go to **Settings → My Fire TV → Developer Options → Install unknown apps** and enable it for
   Downloader.
3. On the PC, serve the APK on the LAN:
   `cd app/build/outputs/apk/debug && python -m http.server 8000`
4. In Downloader, open `http://<pc-ip>:8000/app-debug.apk` and install.

### Overlay permission (needed for boot autostart on Android 10+ / Fire OS 8)
TV settings usually have no screen for this permission. Grant it over adb:
```bash
adb shell appops set org.luach.tv.spike SYSTEM_ALERT_WINDOW allow
adb shell appops get org.luach.tv.spike SYSTEM_ALERT_WINDOW      # verify
```
Measure boot autostart **twice**: once before granting the permission and once after.

### Making it the HOME app (AOSP boxes only)
The manifest has a disabled `activity-alias` named `.HomeAlias` with the `HOME` category.
```bash
adb shell pm enable org.luach.tv.spike/org.luach.tv.spike.HomeAlias
adb shell cmd package set-home-activity org.luach.tv.spike/org.luach.tv.spike.HomeAlias
# then press Home (choose "Always" if a chooser appears)
```
You can also open the diagnostics screen and use **Toggle HOME app**, then press Home.
To undo: `adb shell pm disable org.luach.tv.spike/org.luach.tv.spike.HomeAlias`, or uninstall.
Don't do this on Google TV or Fire TV. Their launchers are locked down, and the result is either
ignored or confusing.

### Useful commands
```bash
adb logcat -s LuachSpike                                   # all app logs, incl. WebView console
adb shell run-as org.luach.tv.spike cat files/events.jsonl # lifecycle log (debug build)
adb shell run-as org.luach.tv.spike cat files/pings.jsonl  # phone clock-drift pings
curl http://<tv-ip>:8770/api/info                          # from a PC on the LAN
curl http://<tv-ip>:8770/api/events.jsonl
```
For WebView DevTools: `chrome://inspect` on a PC with adb connected. Debugging is enabled in
this spike.

---

## How it works (short)

- **Server.** NanoHTTPD binds `0.0.0.0:8770`. If that port is taken it tries 8771 through 8779
  and saves the chosen port in prefs. The server starts in `Application.onCreate`. That runs
  for every reason the process starts (launcher, boot, update), so phones can reach the TV even
  when Android blocks the activity. Request bodies are read by hand from Content-Length. The
  NanoHTTPD multipart parser is never used. gzip is off so SSE is not buffered.
- **API.** The endpoints are:
  - `GET /api/info`
  - `GET /api/events.jsonl`
  - `POST /api/ping {clientNow}` → `{deviceNow, driftMs}`
  - `POST|GET /api/selftest-result`
  - `POST /api/heartbeat`. It is accepted only from loopback, so a phone cannot keep a dead board
    "alive".
  - `GET /api/sse`. It sends `event: tick` with `{now}` every 5 s.
- **Board recovery.**
  - **Renderer crash:** `onRenderProcessGone` destroys the WebView, logs `render-process-gone`
    and creates a new one. After 3 crashes in 60 s it opens DiagActivity instead.
  - **No heartbeat:** if there is no heartbeat for 2 minutes, the board is reloaded. On the 3rd
    strike the WebView is recreated. This is logged as `watchdog-reload`.
  - **Load error:** a main-frame load error is retried every 3 s. After 5 failures DiagActivity
    opens.
- **Remote keys.**
  - Back is never passed to the system. It is forwarded as `window.dispatchEvent(new CustomEvent('tv-back'))`.
  - Pressing Back 5× within 3 s, or the MENU or INFO key, opens the native **DiagActivity**.
    It shows IP, port and WebView version, and has buttons for HOME toggle, overlay settings
    and a renderer crash test (`chrome://crash`).
- **Clock probe.** Every 30 s the app saves `(wall clock, elapsedRealtime, boot count)` with an
  fsync. At process start it compares the current wall clock with that snapshot:
  - `clockWentBackwards: true` after a power cut means the box has **no working RTC**.
  - `yearLooksWrong: true` means the clock reset to 1970 or the build date.

  Later `TIME_SET` broadcasts are logged as `time-changed` with `jumpMs`, which shows how far
  NTP corrected the clock once internet came back.

### Self-test harness contract
The web build of the real engine will produce `app/src/main/assets/www/selftest-bundle.js`. It
is a classic script, not a module, and it defines:

```ts
window.runSelftest = (): Promise<{
  passed: number,
  failed: number,
  results: { name: string, ok: boolean, detail?: string }[],
  userAgent: string,
  intl: { timeZone: string, icuVersion?: string }
}>
// optional: window.SELFTEST_META = { engineVersion, builtAt }
```

`selftest.html` loads the bundle with a 120 s timeout. It also runs built-in environment
probes: Hebrew calendar in ICU, Intl APIs, ES features, screen size. It then POSTs
`{status, bundle, at, durationMs, userAgent, probes, meta, result?, error?}` to
`/api/selftest-result`.

`status` is one of `pass`, `fail`, `bundle-missing`, `bad-bundle`, `error` or `timeout`.

If the bundle is missing, the page shows **"bundle missing"** and still reports the probes.
To test the harness itself, use the board button **"הרץ עם bundle לדוגמה"**, which opens
`selftest.html?bundle=selftest-bundle.example.js`.

---

## רשימת מדידות / MEASUREMENT CHECKLIST

מלאו לכל מכשיר. כתבו תאריך ליד כל מדידה. Fill in one column per device.

| # | Measurement | How | Google TV Streamer | Fire TV Stick 4K (Fire OS) | Xiaomi TV Box S | Cheap AOSP box |
|---|-------------|-----|---|---|---|---|
| 0 | OS / build | Board "Android", `/api/info.android.fingerprint` | | | | |
| 1 | WebView package + version | Board "WebView" + "Chrome ב-UA" | | | | |
| 2 | Self-test: passed / failed | Run selftest on the board, read the result | | | | |
| 2b | Hebrew calendar in Intl (ICU) | selftest probes `hebrewCalendar` | | | | |
| 3 | Phone reachability via QR (ok? latency ms) | Scan QR → phone.html loads; median latency; SSE "מחובר" | | | | |
| 3b | Works on a LAN **without internet** | Unplug the router WAN, repeat 3 | | | | |
| 4a | Boot autostart **without** overlay perm | Power-cycle; events: `boot` → `activity-from-boot`? seconds between | | | | |
| 4b | Boot autostart **with** overlay perm (`appops ... allow`) | Same as 4a | | | | |
| 4c | Server reachable after boot even if the board didn't appear | phone.html right after boot | | | | |
| 5 | Screen stays on 12 h | Leave overnight; screen on? heartbeat count; any `watchdog-reload` / `render-process-gone` | | | | |
| 5b | Screensaver / ambient mode kicked in? | Visual check during the 12 h | | | | |
| 6a | Clock after power cut, **offline** | Disconnect internet, unplug 10+ min, power on; `process-start.clockWentBackwards`, `yearLooksWrong`, phone drift | | | | |
| 6b | Clock correction when internet returns | Reconnect; `time-changed.jumpMs` | | | | |
| 7a | Recovery after update (`adb install -r` with a new versionCode) | `package-replaced` → `activity-from-package-replaced`; board back without touching remote? | | | | |
| 7b | Recovery after uninstall + reinstall | Board back? (no `MY_PACKAGE_REPLACED` on fresh install, so expect manual launch) | | | | |
| 8 | Renderer crash recovery | DiagActivity → "Crash renderer (test)"; `render-process-gone` then board back | | | | |
| 9 | Back key forwarded (`tv-back` toast) | Press Back on the board | | | | |
| 10 | HOME alias usable as launcher | AOSP only; see "Making it the HOME app" | n/a | n/a | | |
| 11 | Port actually used / port conflicts | Board "פורט" (≠ 8770 means a conflict) | | | | |
| 12 | Notes (CEC, eco timer, quirks) | | | | | |

---

## Caveats you will hit

- **The TV panel is not the box.** `FLAG_KEEP_SCREEN_ON` keeps the *Android box* awake. It cannot
  stop the *TV panel's* own eco timer: Samsung "Auto Power Off", LG "Auto Power Off" / "Eco",
  Sony "Idle TV standby" and similar features turn the TV off after N hours without remote
  input.

  Turn these off on the panel for the 12 h test, and write down which setting it was.
- **HDMI-CEC** works in both directions:
  - When the box sleeps or reboots it can switch the TV off or change its input.
  - When the TV is switched off it can put the box into standby.

  Record CEC behaviour per device. You may need to disable CEC ("Anynet+", "SimpLink",
  "Bravia Sync", or "Device control" on Fire TV) on one side.
- **Background activity starts.**
  - Android 10+ (Google TV, Fire OS 8, most new boxes) silently ignores
    `startActivity()` from a receiver unless the app has SYSTEM_ALERT_WINDOW. The broadcast and
    the server still run, so the event log shows `boot` without `activity-from-boot`.
  - Fire OS 7 (Android 9) is not restricted.
  - Some vendor ROMs delay or drop `BOOT_COMPLETED` for sideloaded apps.
- **No foreground service.** If the activity is not on screen, Android may kill the process and
  the server with it. This spike does not try to prevent that. That is a finding, not a bug.
- **Fire TV on Vega OS cannot run APKs.** Newer Fire TV models such as the Fire TV Stick 4K
  Select (2025) run Amazon's Linux-based **Vega OS** and cannot sideload Android apps at all.
  Check that the model you buy runs **Fire OS**. The Fire TV Stick 4K (2nd gen) and 4K Max run
  Fire OS.
- `LOCKED_BOOT_COMPLETED` (before the user unlocks) is not handled. TV boxes normally have no
  lock screen, so this should not matter.
- `chrome://crash` (renderer crash test) is the documented way to simulate a crash. If a WebView
  build ignores it, write "not testable" in row 8.

## Assumptions made while writing this spike

- On devices with several network interfaces, the first address in `lanIps` is the active
  Wi-Fi or Ethernet network. The QR code uses that address.
- Phone clock-drift pings are logged to `pings.jsonl` and logcat, not `events.jsonl`. This keeps
  the boot/launch history readable.
- The board accepts Back as JS only. The only ways out of the app are the Home button or
  DiagActivity.
- The QR encoder (`qr.js`) was written for this spike under MIT, following the public
  algorithm. It is not a verbatim copy of Kazuhiko Arase's library. It supports byte mode,
  level M and versions 1–10, which is up to 213 bytes and plenty for a LAN URL.
