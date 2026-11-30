# UI parity with the ESPHome Device Builder (task 21)

Result of the research in task 21 (2026-11-30). Facts come from the real repositories, cloned shallowly at the tags below; anything not read in the sources is labelled **unverified**.

## Decision (user, 2026-11-30, final after the prototype review)
The user wants the UI to be **structurally the same as the ESPHome Device Builder**: a dashboard of device cards (state pill, Edit, Install, Logs, context menu) and an editor page with a left navigator of accordions, a form panel and a YAML pane in three layouts. Controls do **not** have to look identical.

**Chosen: an Angular (TypeScript) + Angular Material application** (`web/`, built with the Angular CLI in a Docker build stage). Hash routing, relative URLs. The structure and behaviour of the reference are copied; **its markup, CSS and component library (Web Awesome, Lit) are not**. History: the first plan (task 21, option C) was a plain-JS UI on a vendored Web Awesome bundle; the user rejected plain JS ("if I must read JS it is awful"), accepts a compile step, likes the look of Angular Material, dislikes React, and approved Angular Material after reviewing a prototype of the dashboard and the editor (`docs/ui-prototype/`, sources only). ESPHome's WebSocket protocol (46 commands) is **not** implemented: screens use our own `/api/*`.

Why not a fork (A/B): ~157k lines of TypeScript in 926 files (counted with `cat | wc -l` over `src/`: `components` ~86k, `util` ~35k, `platforms` ~12k, `web` ~9k, `api` ~6k, `pages` ~5k) built around OTA, mDNS discovery, remote build farms, labels, packages, Improv, other platforms; stripping that is more work and risk than building the screens we need, and it would tie us to ESPHome's release cadence (frontend `0.1.399` was released on 2026-11-30). Trade-off accepted: no automatic follow of upstream UI changes.

## Sources and version pin
| Item | Value |
|---|---|
| Frontend repo | https://github.com/esphome/device-builder-frontend, tag `0.1.399`, commit `f95ee829409dc214396e735b1312c06b9372d571`, Apache-2.0 (`LICENSE` file read: Apache License 2.0; no `NOTICE` file in the repo) |
| Backend repo | https://github.com/esphome/device-builder, tag `1.28.1`, commit `0449c4bf075212deb903d3408578208fd950072c`, Apache-2.0; protocol doc `docs/API.md` (619 lines; "46 commands" over `/ws`) |
| Stack of the reference | Lit 3.3.3, TypeScript, rspack, pnpm (Node >= 22.18), `@home-assistant/webawesome` 3.7.0, `@mdi/js` 7.4.47, CodeMirror 6, `@tanstack/lit-table`, `sonner-js` (toasts), `esptool-js` 0.7.1, `improv-wifi-serial-sdk` |
| Web Awesome | https://github.com/home-assistant/webawesome, MIT per the GitHub licence field (**verify the package's own LICENSE when vendoring**) |
| Reference screenshots | `docs/screenshots/dashboard-table.png`, `dashboard-discovered.png`, `wizard-board-picker.png` in the frontend repo (looked at: dark theme, blue app bar, rounded cards, pill chips). **No other screen has a screenshot**: more come from running the reference (see "How to copy") or from the user |
| Prebuilt bundle | Published as the PyPI package `esphome-device-builder-frontend` (from the research summary; **unverified**, not needed for option C) |

## Licence and branding plan
- **Nothing is copied from the ESPHome frontend source** (Apache-2.0): the Angular UI is written from the structure seen in screenshots and in the running reference, with Angular Material components. No licence header or `NOTICE` duty arises from that; the repository `NOTICE` gets one informational line naming the reference (`esphome/device-builder-frontend` `0.1.399` and `esphome/device-builder` `1.28.1`) as the design inspiration. If a later task does copy text or code from the reference, it must keep the Apache-2.0 notices (section 4) and say so in `NOTICE`.
- **Angular, Angular Material, RxJS and CodeMirror** are MIT; **esptool-js** is Apache-2.0; **Material Symbols/Roboto** fonts are Apache-2.0/OFL: record the exact packages and versions in `HANDOFF.md` (task 22) and ship their licence texts the way the old `ui/vendor/` did, if bundles carry them.
- **Trademarks:** "ESPHome" and its logo are the project's trademarks (not licensed by Apache-2.0, section 6). The product must not present itself as ESPHome or imply endorsement: **own name ("ESP-RS Builder" is the working title; open question below) and own icon**. Mentions such as "ESPHome-compatible YAML (subset)" are fine.
- **Text:** UI strings are written by us in English; ESPHome *documentation* text (CC BY-NC-SA) is never copied (rule from task 11).

## Reference as captured on 2026-11-30 (structure to reproduce)
Captured from the real ESPHome Device Builder 1.28.1 running locally (venv with `pip install "esphome-device-builder[esphome]==1.28.1"`, `esphome-device-builder --host 127.0.0.1 --port 6052 <config dir>`, screenshots with `puppeteer-core` and Chrome) and from user screenshots of the user's Home Assistant instance.
- **Dashboard** (`/`, `/?view=table`, `/?view=table&yaml=1`): header band (logo, title, subtitle, menu), search, view toggle (cards / table / YAML search), dashed "Filters" button, counter + "Select multiple", cards with name, state icons, Online/Offline pill, file name and an actions row (Edit primary, install, logs, context menu), floating "Create device".
- **Editor** (`/device/<file>.yaml?open=<accordion>&section=<key>&line=<n>`): left **Device navigator** (title, search/menu icons, hint); exclusive accordions *Core configuration* (tiles: ESPHome Core, ESP32 Platform, Logger, Native API, OTA, WiFi, ... + blue "Add configuration"), *Components* (tiles grouped by domain with counts, e.g. SENSOR 8), *Automations*; selecting a tile opens its form and highlights the block in the YAML. Three layouts via icons at the top right: **components only**, **split** (default), **YAML only**; a preview (eye) icon. With nothing selected the middle panel shows the board card (image, tags, "More info", "Change board") and three numbered sections with "Show ..." buttons.
- **Form panel** (WiFi example): title + Docs link + icon, description, fields with label, hint and an external-docs icon; secret-capable fields show the value masked with a "Use secret" selector; collapsible sub-sections (Fallback Access Point), selects, number + unit, switches, a "Show advanced settings (N)" toggle, an Automations block with "Add automation", a red "Delete section" button.
- **Dialogs:** "Create configuration" (Create new project / Advanced set up options / drop a .yaml) then a full-screen board picker; "Add configuration to <board>" and "Choose components for your <board> board" (search, count "21 of 31", category list with counts, cards with image, tag, description, More info, + Add); "How do you want to install the firmware?" (Plug into this computer / On the network / Advanced options); bottom "more" menu (Analyze memory, Clean build files, Validate, Logs).
- **Bottom bar** of the editor: more menu, Install (becomes Update when the device is online), Save.

## Method for tasks 22-26
Build each screen with Angular Material in the structure above, checking against the running reference (`http://127.0.0.1:6052`, started from the venv as described) and the user's screenshots. The prototype review produced the design rules of task 22 (one control-height scale, minimum text sizes, borderless icon buttons, group headers stronger than tiles, dialog title band, non-clipped scrollbars). The reference run is a developer aid; never commit its output or screenshots.

## Screen inventory
Status: **keep** (copy as is), **adapt** (copy, change what it talks to), **drop** (needs something we do not have or is ESPHome-specific). Source = the component/page in the reference.

| Screen / flow | Reference source | Status | Notes |
|---|---|---|---|
| App shell: blue app bar (logo, title, subtitle, overflow menu), dark/light theme | `app-shell*`, `esphome-layout`, `esphome-header-actions`, `styles/theme` | keep | Own logo/name; `ha_ingress` hint (reference slims the header under HA ingress) is relevant to us: copy that behaviour |
| Devices dashboard: table view + card/grid view, search, status dot, name (+ icons), IP column, row actions (edit, install, logs, open web), overflow menu, columns picker, select mode + bulk actions | `pages/dashboard`, `components/dashboard`, `device-card*`, `select-bar` | adapt | Our device = a saved YAML (task 17). Status/IP/online come from the device itself: **we have no mDNS/ping**: start with a build/flash state column instead; columns picker optional |
| "Create device" wizard: board picker (search, chip-family chips, featured boards, "Connect your board"), name, Wi-Fi, finish | `components/wizard`, `onboarding-wifi-dialog` | adapt | Boards from `schemas/boards/*` via our API (`GET /api/boards`), featured = our boards; "Connect your board" (auto-detect) needs Web Serial: **later**; Wi-Fi step writes secrets via our secrets API |
| Device page / YAML editor (CodeMirror) with toolbar (save, validate, install, logs), unsaved-changes dialog | `pages/device`, `yaml-editor`, `codemirror-editor-element`, `unsaved-changes-dialog` | adapt | We already have the editor bundle (task 13), validation with paths, Code/Split/Visual modes: keep our modes inside the copied page layout |
| Add component / board browser | `components/device` (+ `devices/add_component`) | adapt | Component list from `schemas/components` incl. stub badges (task 11) |
| Install dialog (choose method, progress, log) | `firmware-install-dialog`, `install-method-dialog`, `install-details-log` | adapt | Methods: "download .bin" and "flash from browser (Web Serial)"; **drop** OTA/"wirelessly"/"manual download variants" |
| Build/jobs dialog (queue, status, cancel, output) | `firmware-jobs-dialog` | adapt | Fed by build history (task 19) |
| Logs dialog (device logs, ANSI render, level filter, download) | `logs-dialog`, `ansi-log*`, `logs-session` | adapt | Needs task 20 (serial first); compile logs reuse the same renderer |
| Secrets page / editor | `pages/secrets`, `components/secrets` | adapt | Behaviour from tasks 12/14 (masked, quick add) in the copied layout |
| Settings dialog (theme, view, experience level) | `settings-dialog` | adapt | Only theme + default view (stored in `localStorage` as view preferences) |
| Confirm / rename / clone / delete / archive dialogs | `confirm-dialog`, `rename-device-dialog`, `clone-device-dialog`, `archived-devices-dialog` | adapt | Rename/clone/delete map to task 17; archive = optional later |
| Validation result dialog | `yaml-validation-dialog` | adapt | Our diagnostics with paths |
| Toasts, empty/error states, loading, mobile layout (`dialog-mobile`, breakpoints) | `sonner-js`, `styles/empty-state`, `load-message`, `breakpoints` | keep | |
| Command palette (`Ctrl+K`) | `command-palette*` | drop (maybe later) | Nice to have, not needed for parity of the main flows |
| Discovered devices banner + adopt ("Take control") | `discovered-device-card`, `adopt-dialog` | drop | Needs mDNS/ESPHome native API; we cannot discover devices |
| Remote build farm (pairing, peers), receiver settings | `remote-build-panel`, `pair-build-server-dialog`, `accept-peer-dialog`, ... | drop | ESPHome-only |
| Labels, packages, version history, YAML search across devices | `labels`, `packages`, `pages/packages`, `yaml-search-controller` | drop (later) | Not requested; version history could map to git later |
| Troubleshoot / reachability / encryption key / crash decode / reauth wizard / desktop update / feedback / login / guided tour / onboarding | respective components | drop | ESPHome native API, OTA, auth (ours = peer guard) |
| Other platforms (LibreTiny, nRF52, RP2, BK72xx, ...) flashing | `platforms/*`, `web/*` | drop | We target ESP32-C6/S3 only |
| Automations editor | `devices/*`, `automations/*` | drop for now | Tasks 15a-15e are deferred |

## Backend protocol inventory (reference: `docs/API.md`, 46 commands over `/ws`) and our equivalent
We do **not** implement this protocol (decision above). The table records what each group is for and what our own API provides. Status: **have** (exists), **missing** (we need it for a kept/adapted screen: planned in the task given), **n/a** (dropped feature).

| Group (reference commands) | Used by | Our API today | Status / task |
|---|---|---|---|
| `devices/list`, `get_states`, `get_config`, `update_config`, `create`, `update`, `rename`, `delete(_bulk)`, `archive*`, `import*`, `ignore` | dashboard, device page, wizard, dialogs | none (the builder keeps no device) | **missing** -> task 17 (device store: `GET/PUT/DELETE /api/devices*`, rename, clone) plus metadata fields the dashboard shows (title, board, modified, last build status); bulk/archive later |
| `devices/validate` (streaming) | editor, validation dialog | `POST /api/validate` (diagnostics with YAML paths) | have |
| `devices/logs`, `decode_backtrace`, `subscribe_reachability`, `troubleshoot`, `get_encryption_key` | logs, offline dialog | none | logs -> **missing**, task 20; the rest **n/a** |
| `firmware/compile`, `install`, `upload`, `clean`, `*_bulk`, `get_jobs`, `get_job`, `follow_job(s)`, `cancel`, `clear`, `get_binaries`, `download_token`, `analyze_memory`, `reset_build_env`, `clear_queued_update` | install dialog, jobs dialog | `POST /api/build`, `GET /api/jobs/{id}`, `/ws` log stream, `GET /api/jobs/{id}/firmware.bin` | partly **have**; history, per-device jobs, cancel -> **missing**, task 19; OTA/queued-update/memory analysis **n/a** |
| `boards/get_boards`, `get_board`, `get_compatible_boards` | wizard, device page | `GET /api/boards` (raw schemas) | have; search/filter/paging done client-side or a small query param: task 24 |
| `components/get_categories`, `get_components`, `get_component_bodies`, `get_pin_registry_modes` | add-component browser | `GET /api/components` (raw schemas, stubs flagged) | have; categories derived from `kind`/`yaml_key` in the UI |
| `automations/*`, `editor/migrate_config` | automation editor | none | **n/a** (15a-15e deferred) |
| `config/version`, `config/serial_ports`, `config/get_preferences`, `config/set_preferences` | header, settings, install | none | version: **missing** (tiny, task 22); serial ports **n/a** (browser Web Serial); preferences = `localStorage`, no server |
| `config/get_secrets`, `set_secret`, `set_wifi_credentials` | secrets page, wizard | `GET /api/secrets`, `PUT/DELETE /api/secrets/{name}`, `GET/PUT /api/secrets/file` | have (Wi-Fi step in the wizard uses `PUT`) |
| `auth/*` | login | peer guard (task 14) | **n/a** |
| `onboarding/*`, `labels/*`, `version_history/*`, `remote_build/*`, `yaml/search`, `subscribe_events`, `ping` | various | none | **n/a** (live updates of the device list: re-fetch or reuse `/ws`) |

Open point for task 23: the dashboard wants live status (a build started in another tab); the first version re-fetches on focus and after actions, optionally a small `/ws` event for job changes.

## Re-plan of tasks 17-26 (final)
- **17** device store backend: keep (dashboard fields `board_label`, `last_build`). **18** device list UI: superseded by 23-25. **19** build history: keep (UI = jobs/install dialogs of 25b, state on the dashboard). **20** device logs: keep (UI after 25b).
- **22** Angular foundation, design rules, shell (`web/`, served at `/`, was `/new/` until task 26). **23** dashboard. **24** create-device wizard and board picker. **25** device page (navigator, forms, YAML), install/jobs, secrets/settings: split into 25a-25c on start. **26** remove the old `ui/`.
- Order: 17 -> 22 -> 23 -> 24 -> 19 -> 25a -> 25b -> 25c -> 20 -> 26 (16 is independent; 15a-15e deferred).

## Effort and risk
- Effort: large but incremental; every task leaves a working add-on (old UI stays until 26). Biggest costs: the device page (schema-driven forms, YAML pane, three layouts) and the install dialog (Web Serial).
- Risks: (1) a Node build stage in the Docker image (cannot be run here: no Docker; verify with `ng build` locally and report honestly); (2) visual fidelity checked only by eye and headless Chrome; (3) bundle size of Angular + Material + CodeMirror (measure in 22, set budgets deliberately); (4) the logic ported from `ui/lib/*.js` to TypeScript must keep its tests.

## Open questions for the user
1. **Product name and logo** (not ESPHome's). Working title "ESP-RS Builder", neutral icon.
2. Must-have screens for the first release (assumed: dashboard, wizard, device page with forms and YAML, install/flash, secrets); which can wait (logs dialog, settings polish).
3. Dashboard without online/offline status at first (no mDNS): shows the build state instead. Acceptable?

## Parity progress (updated per task)
- [x] Create-device wizard (task 24, v0.11.0): entry panel with .yaml import, board picker (search, chip-family filter, Featured / Other boards, tags, More info), name step with live conflict check, Wi-Fi step through secrets (new / existing / skip), starter YAML, created dialog. Dropped: board auto-detection, "I don't know what board I have", bundles.
- [x] Devices dashboard (task 23, v0.10.0): cards and table, search, filters (build state, board), sort, select mode with bulk delete, per-device menu (download YAML, rename, clone, validate, delete), create dialog, URL state, empty / error states.
- [ ] Dashboard items not done on purpose: columns picker, discovered devices, archive, labels, bulk actions other than delete, Install / Logs / Build buttons (wait for tasks 19, 20, 25b).
- [x] Device page (task 25a, v0.13.0): route `#/device/<id>`, CodeMirror YAML pane with validator markers and `!secret` completion, navigator accordions (core / components by kind / automations placeholder) with badges and filter, schema-driven forms (string, number, switch, enum, pin, id reference, secret with picker, nested objects), add component dialog (search, kind filter, stubs greyed), delete section, three layouts, validate, save (`Ctrl+S`), unsaved-changes guard, overwrite check. Not done on purpose / later: pinout drawing, automations (15 deferred), analyze memory / clean build files, `Move to secrets` and inline new secret (25c), install and jobs (25b).
- [x] Install and jobs (task 25b, v0.14.0): Install dialog (download / Web Serial), jobs dialog with live ANSI log and per-device history (view log, download, delete), Install / Build / Download firmware / Build history on the device page and the dashboard. Not done on purpose: cancel and clean build files (no server route), OTA, memory analysis.
- [x] Secrets page and settings (task 25c, v0.15.0): `#/secrets` (add / replace / delete, masked file, *Show values* edit + save, leave guard), device-page picker *new secret...* and *Move to secrets*, settings dialog with the default layout. Not done on purpose: pinout drawing, per-device secrets.
- [ ] Logs (20), removal of the old UI (26).
