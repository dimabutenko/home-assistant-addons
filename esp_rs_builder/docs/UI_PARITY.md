# UI parity with the ESPHome Device Builder (task 21)

Result of the research in task 21 (2026-11-30). Facts come from the real repositories, cloned shallowly at the tags below; anything not read in the sources is labelled **unverified**.

## Decision (user, 2026-11-30, refined during task 21)
The user wants the UI to **look the same** as the ESPHome Device Builder (layout, markup, styles, navigation). The user explicitly said the copy does **not** have to use ESPHome's engine (Lit + TypeScript + rspack): *copy the markup and styles, write the UI ourselves.*

**Chosen option: (C) own UI, visual copy.** Plain ES modules (build-less, like the current `ui/`), the **markup and CSS transcribed from the reference**, and the same component library under the hood (Web Awesome, MIT, vendored as one prebuilt bundle like CodeMirror in task 13). We do **not** copy ESPHome's WebSocket protocol: the screens call our own `/api/*` (grown as needed), so there is no protocol drift to track and no dead "ESPHome-only" commands.

Why not (A)/(B): the frontend is ~157k lines of TypeScript in 926 files under `src/` (counted with `cat | wc -l`: `src/components` ~86k, `src/util` ~35k, `src/platforms` ~12k, `src/web` ~9k, `src/api` ~6k, `src/pages` ~5k) built around ~46 backend commands for OTA, mDNS discovery, remote build farms, labels, packages, version history, Improv Wi-Fi, LibreTiny/nRF52/RP2 flashing; removing that "logic" from the source is more work and more risk than transcribing the screens we need, and it would tie us to the ESPHome release cadence (the frontend released `0.1.399` on 2026-11-30, i.e. several times per day). Trade-off accepted: the copy is a **snapshot** (pinned commit); later ESPHome UI changes are not followed automatically.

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
- **Apache-2.0 (copying markup/CSS/text from the frontend):** keep the original copyright/licence header in every file that is a transcription; put a copy of the Apache-2.0 `LICENSE` text under `ui/third_party/esphome-device-builder-frontend/`; mark modified files ("transcribed from ... , changed: plain JS, our API"); add an entry to the repo `NOTICE` (source URL, tag, commit, what was copied). No `NOTICE` upstream, so nothing to carry over.
- **MIT (Web Awesome, `@mdi/js` is Apache-2.0):** vendor with their licence files next to the bundle, as done for CodeMirror (`ui/vendor/*.LICENSE`).
- **Trademarks:** "ESPHome" and its logo are the project's trademarks and are **not** licensed by Apache-2.0 (section 6). Our product must not present itself as ESPHome or imply endorsement: **own product name and own logo/icon**, the layout and look stay. Mentions like "compatible with ESPHome YAML (subset)" are fine. The ESPHome house logo, name in the header and `favicon` are not copied.
- **Text/i18n:** the UI strings (`src/translations/en.json`, 2382 keys) are copied only where a screen needs them; English only (our CHANGELOG/UI language). ESPHome *documentation* text (CC BY-NC-SA) is never copied (rule from task 11).

## How to copy (method for tasks 22-25)
1. **Theme:** the reference composes Web Awesome's CSS layers (`src/styles/theme.ts`, 87 lines + `apply-theme.ts`, 138) and shared style modules (`src/styles/*.ts`, ~2.5k lines: dialogs, buttons, inputs, banners, tables). Extract the CSS text of those `css\`...\`` templates into static CSS files (`ui/theme/*.css`) once.
2. **Components:** Web Awesome custom elements (`wa-button`, `wa-dialog`, `wa-select`, `wa-option`, `wa-icon`, `wa-tooltip`, `wa-spinner`, `wa-badge`, `wa-switch`, `wa-checkbox`, `wa-callout`, `wa-dropdown`(+item), `wa-divider`, `wa-radio(-group)`, `wa-popup`, `wa-combobox`: the 18 that the reference uses, counted over all of `src`) are plain custom elements usable from plain JS. Bundle only those (+ the icons we use) once with esbuild into `ui/vendor/webawesome.js` (recipe in `ui/vendor/README.md`, no npm at image build).
3. **Screens:** for each screen read the Lit template (`html\`...\``) and its `css\`...\`` and transcribe into a plain ES module (template literals + a tiny DOM helper); event handlers call our API. Same class names/structure where reasonable so the CSS transfers unchanged.
4. **Reference rendering (recommended aid, not required):** build the reference in the scratchpad (`pnpm install && pnpm build`, needs network) against a small mock `/ws` server and screenshot every screen in headless Chrome (puppeteer-core, as in task 14). This gives the exact visuals for screens without a published screenshot and the side-by-side checks of task 24/25. Never commit the reference build.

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

## Re-plan of tasks 17-24 (done in this task)
- **17** device store backend: **keep**, add the metadata the dashboard needs (see its spec).
- **18** device list UI: **superseded** by 22-24 (the dashboard screen replaces it).
- **19** build history: **keep**; its UI part is the jobs/install dialogs of task 25.
- **20** device logs: **keep** (draft); UI = the copied logs dialog, in task 25 or after it.
- **22** theme + vendored Web Awesome + app shell (no devices yet).
- **23** dashboard screen (table + grid, search, actions) on the 17 API.
- **24** create-device wizard (board picker from `schemas/boards`).
- **25** device page (editor in the copied layout), install dialog, jobs/validation dialogs, secrets and settings screens: split into 25a-25c when started.
- **26** remove the old `ui/` (single page), Dockerfile/CI/README cleanup.
Order: 17 -> 22 -> 23 -> 24 -> 19 -> 25 -> 20 -> 26 (16 is independent; 15a-15e deferred).

## Effort and risk
- Effort: large but incremental; every task leaves a working add-on (old UI stays until 26). Biggest costs: the device page (editor modes inside the new layout) and the install dialog (Web Serial flow).
- Risks: (1) visual fidelity without a screenshot per screen -> use the reference rendering aid or user screenshots; (2) Web Awesome bundle size (measure; tree-shake to the 18 components); (3) the copy drifts from upstream over time (accepted, snapshot); (4) mobile/dark-light details only checked in headless Chrome.

## Open questions for the user
1. **Product name and logo** for the header (must not be ESPHome's). Until answered, tasks use the working title "ESP-RS Builder" and a neutral icon.
2. Which screens are **must-have for the first release** (assumed: dashboard, wizard, device page with editor, install/flash, secrets) and which can wait (logs dialog, settings, command palette)?
3. Theme: dark only (as in the screenshots), or follow the system and offer both?
4. Can you send **screenshots of the real ESPHome Device Builder** for: the device page (editor), the install dialog, the logs dialog, the secrets page, settings? (Alternative: I render the reference locally, see "How to copy" step 4: needs network and your OK for installing pnpm packages in the scratchpad.)
5. Is it acceptable that the dashboard shows **no online/offline status** at first (we cannot discover devices without mDNS)?
