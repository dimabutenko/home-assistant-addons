# 25b — New UI, step 4b: install and jobs dialog

> Needs 19 (build history API, DONE) and 25a (device page, DONE). Status: see `00-index.md`.

## Goal
From the device page and the dashboard the user can build a device's firmware and get it onto the board: an Install dialog (download the `.bin` or flash it from the browser with Web Serial), and a jobs dialog with the live build log and the device's build history.

## Scope
Everything is a client-side change in `web/` (no server change): the API client already has `startBuild(yaml, device)`, `deviceBuilds`, `jobLog`, `deleteJob`, `firmwareUrl`, `watchJob`.

1. **`web/src/app/build/` (shared by the device page and the dashboard):**
   - `ansi.ts` - pure: ANSI SGR colour codes -> list of `{text, cls}` segments (escapes are never rendered); `build-logic.ts` - pure: duration / size / time / status labels, `latestFirmware(records)`.
   - `flash.ts` - port of `ui/lib/flash.js`: `serialSupported()` and `flashImage(bytes, {log, progress})` with `esptool-js` from npm (exact version recorded in `HANDOFF.md`), merged image at offset 0x0, `flashMode/Freq/Size: 'keep'`, `compress`, reset after.
   - `install-dialog.ts` - "How do you want to install the firmware?": *Download firmware* and *Plug into this computer* (disabled with a reason when Web Serial is missing); "On the network" is dropped (no OTA). Closes with the choice.
   - `jobs-dialog.ts` - opened with `{device, yaml?, then?}`. With `yaml` it starts a build (`startBuild(yaml, device)`) and follows it through `watchJob` (ANSI log, status pill, elapsed time); handles `invalid` (shows the diagnostics, no job), 409 busy and other errors. When the build succeeded and `then` is `download` / `flash`, it downloads the image / flashes it (progress bar, log lines). Below the log: the device's history from `deviceBuilds` (status, start time, duration, size, Download, View log, Delete) refreshed after every change; a stored log is shown through `jobLog`. A running build cannot be cancelled (the server has no cancel route): the dialog says it keeps running when closed and is found again in the history.
   - `build-actions.ts` - an injectable service with `install(device, yaml)`, `build(device, yaml)`, `history(device)` and `downloadLatest(device)` that opens these dialogs; used by both screens.
2. **Device page** (`device.html` bottom bar): *Install* (primary), *Build* (log only) and a *More* menu (*Build history*, *Download firmware* of the newest stored image). They build the **text in the editor** (not necessarily saved; the dialog says "unsaved changes" when it differs from the saved text) and are disabled while the YAML does not parse. *Validate* stays.
3. **Dashboard:** Install / Build / Download firmware (+ Build history) in the card and table "more" menu and an *Install* button on the card; they read the saved YAML with `deviceYaml(id)`. Unreadable devices (`error`) cannot be built.
4. Dropped for lack of a server route (recorded in `ARCHITECTURE.md`): cancel, *Clean build files*. *Logs* (device logs) stays out until task 20.
- Out of scope: OTA, memory analysis, device logs (20), secrets page and settings (25c).

## Constraints
- Same rules as 25a (`web/README.md`): hash routing, relative URLs, no secrets in `localStorage`, standard design tokens, no hard-coded board/component names.
- `esptool-js` is a new dependency: exact version (no `^`), recorded in `HANDOFF.md`; imported lazily (`import()`) so it stays out of the initial bundle (budget 800 kB / 1.5 MB).
- The log is text from the server (already redacted): render it as text, never as HTML.
- Real flashing cannot be verified without hardware, a real build not without Docker: say so.

## Verification
- `npx ng build` (budgets) and `npx ng test --watch=false`: specs for `ansi.ts`, `build-logic.ts`, `flash.ts` (`serialSupported`, with a fake `navigator`), and the jobs dialog / install dialog with a fake `ApiClient` (states: running, succeeded, failed, invalid, busy; history rows; delete).
- Headless Chrome against a local `builder-server` started with a temp data folder (`BUILDER_DEVICES_DIR` etc.; scripts in the scratchpad, not committed): device page buttons, Install dialog, a build that fails fast without Docker/toolchain (real error path), a stored build record seeded on disk (history, log view, download), dashboard menu. Web Serial flashing and a real build are reported as not verified.

## Definition of Done
- [x] As scoped; `ng build` and `ng test` pass.
- [x] `ARCHITECTURE.md` ("Install and jobs (task 25b)"), `web/README.md`, `docs/UI_PARITY.md` rows, `CHANGELOG.md`, `config.yaml` version bump (0.14.0).
- [x] `00-index.md` and `HANDOFF.md` updated (next: 25c) with the esptool-js version and an honest list of what was not run.
