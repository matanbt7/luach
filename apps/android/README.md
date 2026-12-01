# apps/android: the Android TV app

- **`server/`**: the device API in Kotlin (plain JVM, no Android dependencies).
  - It is the same contract as `packages/server-node`.
  - It validates with the JSON Schemas exported from the contract (`packages/contract/schema`), plus the cross-field rules in `Contract.kt`.
  - **Passes all 31 tests of `packages/conformance`**, run on the PC against this exact code.
- **`app/`**: the TV shell, inherited from `apps/android-spike` together with its recovery machinery:
  - a full-screen WebView;
  - keep-screen-on;
  - start after boot and after an update;
  - renderer-crash recovery;
  - a 2-minute watchdog fed by the board's `/internal/heartbeat`;
  - the diagnostics screen.
- **What it embeds:** the shared server, plus `apps/web/dist` (board + admin) as `assets/www`, and the contract schemas as `assets/contract`.

## Build
```powershell
npm run build -w @luach/web                              # board + admin -> apps/web/dist
npx tsx packages/contract/scripts/export-json-schema.ts  # schemas + contract-meta.json
$env:JAVA_HOME = 'C:\Program Files\Microsoft\jdk-17.0.21.103-hotspot'
& "$env:LOCALAPPDATA\gradle\gradle-8.9\bin\gradle.bat" -p apps/android --no-daemon :app:assembleRelease
```
- **Output:** `apps/android/app/build/outputs/apk/release/app-release.apk`. It is signed with the debug key until a release key exists.
- **Install:** `docs/guides/07-hatkana-streamer.md`.

## Conformance on the PC (same code as on the TV)
```powershell
& "$env:LOCALAPPDATA\gradle\gradle-8.9\bin\gradle.bat" -p apps/android --no-daemon :server:fatJar
java -jar apps/android/server/build/libs/luach-server.jar --data <tmp>/data --schema packages/contract/schema --static <tmp>/www --port 8775 --test
$env:BASE_URL = 'http://127.0.0.1:8775'; npx vitest run packages/conformance
```
`<tmp>/www` needs a `board.html` and a `.env`, and `<tmp>/secret.txt` needs the marker `LUACH-CONFORMANCE-OUTSIDE-STATIC-ROOT` (see `packages/conformance/test/harness.ts`).

Result (1.12.2026): **31/31 passed**.

## Not yet verified
- **Not run on a real streamer or an emulator yet.** Use the device checklist in guide 07.
- A release signing key, and Play / Amazon store listings.
