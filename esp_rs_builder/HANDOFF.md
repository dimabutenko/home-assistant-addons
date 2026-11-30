# HANDOFF

## Status
- **Tasks 01-14, 15 (research), 17 (device store backend), 21 (UI research) and 22 (Angular foundation) DONE; 15a-15e DEFERRED by the user; 18 SUPERSEDED. UI decision FINAL: Angular + Angular Material, structural copy of the ESPHome Device Builder, own backend API** (`docs/UI_PARITY.md`, prototype in `docs/ui-prototype/`). Next = 23 -> 24 -> 19 -> 25a-c -> 20 -> 26 (16 is independent). Version 0.9.0.
- Older context (task 14 and before) is kept below; the verified/not-verified lists of earlier tasks still apply to `ui/`.

## Task 22 result (2026-11-30)
- Done: `web/` Angular workspace (shell, hash routes `#/`, `#/device/<id>`, `#/new`, `#/secrets` as placeholders, `#/kit` showing all shared pieces; theme dark/light/system; About with the server version; typed API client `src/app/api/`; editor state in the hash query `src/app/editor-state.ts`; shared `Tile`, `GroupHeader`, `StatusPill`, `Confirm`, `Notify`, settings/about dialogs; design rules as `--ui-*` tokens in `src/styles.scss`, documented in `web/README.md`). Server: `/new/` served from `BUILDER_WEB_DIR` (`static_files.rs`, `/new` redirects to `new/`), new `GET /api/info`, `BUILDER_VERSION`. Image: Node build stage (`node:24.22.3-bookworm-slim`), `COPY --from=web`, `BUILD_VERSION` arg (CI passes it from `config.yaml`: `.github/workflows/build-esp-rs-builder.yml`; the path filter `esp_rs_builder/**/*` already covers `web/`), `.dockerignore`. Docs: `ARCHITECTURE.md` ("Web UI foundation"), `README.md`, `CHANGELOG.md` + `config.yaml` 0.9.0, addon-check `reference.md` version.
- **Exact dependency versions (new, build-time only; from `web/package-lock.json`):** `@angular/core|common|compiler|forms|platform-browser|router|build|cli|compiler-cli` 22.3.0, `@angular/material` 22.3.0, `@angular/cdk` 22.3.0, `rxjs` 7.8.2, `tslib` ^2.3.0 (lock), `typescript` 6.0.3, `vitest` 5.1.2, `jsdom` 31.0.1, `prettier` 3.10.1 (CLI default, not wired into a script), `@fontsource/roboto` 5.3.0 (latin 400/500 only), `material-icons` 1.13.14 (regular woff2 only), Node build image 24.22.3. No lint tool: the CLI default setup ships none. CodeMirror and esptool-js are NOT added yet (task 25). Bundle: initial 652 kB raw / 143 kB transfer; budget raised to 800 kB warning / 1.5 MB error on purpose.
- Verified here: `npx ng build` (no warnings), `npx ng test --watch=false` (4 files, 12 tests), `cargo test --workspace` all pass (new `serves_new_ui_under_new_prefix_and_reports_version`), `cargo clippy --workspace --all-targets` clean. Headless Chrome (`puppeteer-core`, script in the session scratchpad, not committed) against a local `builder-server`, directly and behind a simulated ingress prefix (`/api/hassio_ingress/tok123/`, a stripping proxy): no console errors, no failed requests, icon font loaded, all routes work (unknown -> `#/`), version shown, all text buttons and the search field 36 px, icon buttons 36x36 / no border / 20 px icon / same centre line, group header 18 px vs tile 14 px, dialog title band 56 px / 18 px, description-less tile more compact, theme switch changes the surface colour and is stored.
- **Not verified (cannot run here):** the Docker multi-stage build (no Docker; `npm ci` on aarch64 with the optional native `lmdb`/`msgpackr-extract` prebuilds), the CI `build-args`, real HA ingress, the About version from a real image, behaviour on narrow/mobile layouts, Firefox/Safari, a human look at the visuals (only one screenshot was checked by the agent). Not run: `cargo fmt --check` (pre-existing diffs), `addon-check` by the skill (checked by hand: 0.9.0 = CHANGELOG, Dockerfile COPY paths exist, no new privileges, `/data` unchanged).
- Decisions: HttpClient not used (plain `fetch` in `ApiClient`, easier to test); `#/kit` route kept as a permanent design-check page (remove or hide in task 26); budgets raised; Roboto and icons bundled (no Google Fonts); version for About comes from the server, not baked into the bundle.
- Context judgment: task 23 builds on the same `web/` subsystem and needs the device API (17) and the shared pieces: a **new chat** is still cheaper (this one is heavy with build output); re-read `web/README.md` + `ARCHITECTURE.md` "Web UI foundation".

## Task 17 result (2026-11-30)
- Done: `crates/builder-server/src/devices.rs` (`DeviceStore`, `valid_id`, limits 200 devices / 8 MiB, unit tests), routes + handlers at the end of `lib.rs` (`/api/devices`, `/{id}`, `/{id}/rename`, `/{id}/clone`), `AppState::with_devices_dir` / `init_devices`, `BUILDER_DEVICES_DIR` in `main.rs` and the Dockerfile, atomic write shared with the secrets store (`secrets::write_atomic`). List item: `{id, name, board, board_label, last_build (always null until task 19), modified (epoch ms), error}`; an empty file is a blank draft (`error: false`). Docs: `ARCHITECTURE.md` ("Device store"), `README.md`, `CHANGELOG.md` + `config.yaml` 0.8.0. No new dependency.
- Verified here: `cargo test --workspace` all pass (new: 6 store unit tests, `device_store_api`, `device_store_limits_return_413`), `cargo clippy --workspace --all-targets` clean, addon-check (0.8.0 = CHANGELOG, Dockerfile COPY paths unchanged, `/data/devices` not in `backup_exclude`, CI path filter covers the folder, no new privileges).
- **Not verified (cannot run here):** Docker image, a real `/data` volume and backup inclusion, `0600` on Unix (code path only, no Unix host), ingress behaviour of the new routes. Not run: `cargo fmt --check` (pre-existing diffs). Case-folding on Windows is moot: ids are lowercase only and checked before joining.
- Known limits: no ETag (last write wins, two tabs can overwrite each other: UI warns in task 25); a device saved under one id keeps its YAML `name:` independent of the id (rename changes only the file name).
- Context judgment: task 22 is a different subsystem (Angular/TypeScript front end, Node toolchain): start a **new chat**.

## Completed artifacts (task 14)
- Server: `peer_guard` middleware + `AppState::with_allowed_peers` (`crates/builder-server/src/lib.rs`), `BUILDER_ALLOWED_PEERS` parsing and `into_make_service_with_connect_info` in `main.rs`, env in `Dockerfile`, test in `tests/api.rs`.
- UI: `ui/lib/secrets.js` (pure: `secretCompletion`, `maskSecretsText`, `suggestSecretName`, `moveToSecret`, `validSecretName`), `ui/lib/api.js` (`listSecrets`, `readSecretsFile`, `writeSecretsFile`, `putSecret`), `ui/app.js` (dialog, `secretTools` picker, `completionSource`, `refreshSecretNames`), `index.html`, `style.css`; tests `ui/test/secrets.test.js`. Docs: `ARCHITECTURE.md` ("Secrets UI (task 14)", peer access in "Secrets"), `README.md`, `CHANGELOG.md` 0.7.0, `config.yaml` 0.7.0, addon-check `reference.md`.

## Completed artifacts (task 13)
- Engine: `crates/builder-engine/src/parse.rs` (`parse_marked`, `ParseError`, `SECRET_MARKER`), exported from `lib.rs`.
- Server: `POST /api/parse` in `crates/builder-server/src/lib.rs` (no `State`: never touches the secrets store).
- UI: `ui/lib/yamlpos.js` (path -> line), `ui/lib/model.js` (`fromConfig`, `isSecretRef`, `secretText`, `parseSecretText`, extras, emitter fixes), `ui/lib/api.js` (`parseYaml`), `ui/app.js` (text = source of truth, locking, modes, editor fallback), `index.html`, `style.css`; tests `ui/test/editor.test.js`.
- Vendored: `ui/vendor/codemirror.js` (+ `codemirror.LICENSE`, source and recipe in `ui/vendor/codemirror-src/`, `README.md`). Docs: `ARCHITECTURE.md` ("YAML editor and view modes"), `README.md`, `CHANGELOG.md` 0.6.0, `config.yaml` 0.6.0, addon-check `reference.md`.

## Decisions (task 14)
- No new dependencies. The secrets dialog uses a plain `<textarea>` (masked read-only view, editable only after *Show values*), not a second CodeMirror instance: masking values inside CodeMirror is not worth the bundle size.
- Pickers only on `x-secret` fields; other string fields still accept `!secret name` typed as text.
- The Bash guard hook blocks commands that mention the secrets file name, and the post-edit hook flags test fixtures that look like passwords: use neutral names (`dummy-value`) and the Edit/Write tools.

## Decisions (task 13)
- **Editor = option (a): vendored CodeMirror 6 bundle** built once with esbuild 0.28.2 (packages: state 6.7.6, view 6.44.2, commands 6.11.2, language 6.13.1, lint 6.9.8, autocomplete 6.20.4, lang-yaml 6.1.3; all MIT). **New dependencies recorded:** these npm packages, used only to produce the committed bundle (no npm at image build). Facade API `createEditor({parent, doc, onChange, completions})` -> `getText/setText/setDiagnostics/setCompletions/focus`; `setCompletions` is the hook for task 14.
- **`/api/parse`** returns `200 {"config"}` or `422 {"error": {message, line, column}}`; `!secret name` -> `{"$secret":"name"}`; other tags and non-string keys are errors. No secret value is resolved or read.
- **Sync:** the YAML text is the source of truth; text edit -> 300 ms -> parse -> `fromConfig` -> forms; form edit -> emitter rewrites the text. Forms are locked while a parse is pending or failed. What is lost on a form edit: comments, original key order (see open item 5), `null`/`''` values inside component entries.
- **YAML preview removed** (the editor replaces it); a literal password is visible in the editor, so use `!secret`.
- **Diagnostics -> code:** indentation scanner (`yamlpos.js`), block-style YAML only; flow collections / multi-line scalars count as one line.
- `ARCHITECTURE.md` has stray cp1252 bytes and CRLF; edit with byte-safe tools. The Bash guard hook blocks commands whose text looks like a secrets-file read (even `f.key` in a heredoc): write helper scripts with the Write tool and run them by path.

## Known limitations / follow-ups (no task yet unless noted)
- Stubs are shape-only (task 11); filters/automations -> task 15; XIAO drawing -> task 16.
- API has no auth (H2).
- The last build ELF (with compiled-in credentials) stays in `/data/work/target`; the per-job `generated.rs` holds real values until pruned (last 5 kept).
- Build timeout kills only `cargo`, not its children. CI rebuilds on any `esp_rs_builder/**` change.
- From task 10, still open (low): HA discovery payload length check; `shared_done` per module for a second PCNT user; `extends` edge cases; `total` sub-sensor icon; `f32` total precision.

## Environment notes / blockers
- `cargo` is not on the Git Bash PATH by default: `export PATH="$PATH:/c/Users/Dima/.cargo/bin"`. `espflash 4.7.0` is in `~/.cargo/bin`. Node 26 is on PATH; Chrome is at `C:\Program Files\Google\Chrome\Application\chrome.exe` (usable with `puppeteer-core` for UI checks).
- Rebuilding the editor bundle needs network (`npm ci` in `ui/vendor/codemirror-src`).
- Nothing is pushed (push needs explicit approval).

## Token / context assessment
- The main line is finished; any follow-up (task 15 or 16) is a different subsystem: start a **new chat** (re-read `CLAUDE.md`, `ARCHITECTURE.md`, this file and the spec).

## Task 21 result (2026-11-30)
- Research: real sources read (shallow clones, deleted); the real ESPHome Device Builder 1.28.1 was run locally in a scratchpad venv and driven with `puppeteer-core`; the user also sent screenshots from their Home Assistant instance (the browser tool returns grey screenshots on form views there). Frontend tag `0.1.399` commit `f95ee82...`, backend `1.28.1` commit `0449c4b...`, both Apache-2.0.
- **Prototype review (user, 2026-11-30): approved the direction;** remarks, now the design rules of task 22: sizes inconsistent (search field and buttons too big, counter/"Select multiple" tiny), icon buttons should have no borders and be centred, editor footer buttons misaligned, group headers (SENSOR/SWITCH/BUTTON) must look bigger than the tiles inside, dialog title band too thin and description-less cards oversized, dialog scrollbar clipped by rounded corners; the accordion navigator was liked.
- **New dependencies planned (task 22; build-time only, Node stage in the Dockerfile):** Angular 22.3 (core, cli, material, cdk, rxjs), TypeScript 6, CodeMirror 6 and esptool-js from npm. The old vendored bundles go away in task 26. Record exact versions in task 22.
- Cannot be verified here: Docker multi-stage build (no Docker), real ingress, Web Serial on hardware.
- **Open questions for the user** (also in `UI_PARITY.md`): product name/logo (working title "ESP-RS Builder"); must-have screens for the first release; dashboard without online/offline status (build state instead).
- Context judgment: task 17 is a backend task (Rust), a different subsystem: start a **new chat**.

## Task 15 refinement (2026-11-30)
- Research was done on the code (no external fetch): drivers publish through `state.sender().send` (hook point for filters = new `Slot::publish`), `WATCH_RECEIVERS = 3` is full (raise in 15c), the ESPHome importer already tags `filters`/`on_*`/`then` as "see task 15", `interval` is a stub. Decisions D1-D6 are in `ARCHITECTURE.md` ("Filters and automations (task 15)"); the main ones: no user Rust and no escape hatch (D1), catalogs as schemas (D3), ESPHome time strings inside filters/automations (D4, **user may veto: it breaks the unit-suffix convention only inside filters/automations**).
- Created: `docs/tasks/15a..15e`, task 15 marked superseded, index rows. No dependency added. The filter/action names in the specs are from memory of ESPHome and must be verified against the ESPHome schema/docs at the start of 15a and 15b.
- Open question for the user: keep the `then`-style ESPHome syntax for `on_boot` under `esphome:` (15c decides from the current YAML shape).
- Context judgment: 15a is a different subsystem (engine + firmware) from this docs-only turn: start a **new chat**.

## Prompt for next session
```
Work in esp_rs_builder/. Read esp_rs_builder/CLAUDE.md, ARCHITECTURE.md (incl. "Web UI foundation (task 22)", "UI direction (task 21)" and "Device store (task 17)"), web/README.md and HANDOFF.md. Tasks 01-14, 15 (research), 17 (device store backend), 21 (UI research) and 22 (Angular foundation, v0.9.0) are DONE; 15a-15e are deferred; 18 is superseded. Execute docs/tasks/23-ui-dashboard.md only (devices dashboard in web/, using /api/devices and the shared pieces and design rules of task 22). Verify with ng build / ng test / headless Chrome as the task specifies and cargo test --workspace if the server is touched; say honestly what could not run (no Docker here). Then update 00-index.md and HANDOFF.md with the next-session prompt (task 24: create-device wizard).
```
