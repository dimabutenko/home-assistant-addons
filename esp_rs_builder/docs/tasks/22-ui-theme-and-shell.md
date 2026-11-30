# 22 — New UI, step 1: theme, vendored Web Awesome and the app shell

> Decision and method: `docs/UI_PARITY.md` (option C: own plain-JS UI, markup/CSS transcribed from the ESPHome Device Builder frontend `0.1.399` at commit `f95ee82`). Read its "Licence and branding plan" and "How to copy" first.

## Goal
A new front end shell that looks like the ESPHome Device Builder (blue app bar, dark/light theme, Web Awesome components, same typography/spacing/dialog chrome) is served by the add-on next to the old UI. It has routing, the header with an overflow menu, theme handling and empty pages; screens arrive in 23-25. Nothing of the old `ui/` is changed or removed.

## Scope
- **Location:** new folder `ui2/` (served at `/` after task 26 replaces `ui/`; until then at `/new/`, relative URLs only so it works under HA ingress; the old UI stays at `/`). Plain ES modules, no framework, no build step at image build.
- **Theme:** extract the CSS text of the Web Awesome theme layers composed in the reference's `src/styles/theme.ts` + `apply-theme.ts` and the shared style modules (`src/styles/*.ts`: dialog chrome, buttons, inputs, banners, empty state, shared) into static files under `ui2/theme/`. Light/dark via the same mechanism as the reference (class/attribute on the root) and `prefers-color-scheme`; the choice is stored in `localStorage` (view preference only). Every transcribed file keeps the upstream copyright/licence header and a "transcribed from <path>@<commit>; changed: ..." line.
- **Web Awesome bundle:** one `esbuild` bundle `ui2/vendor/webawesome.js` with only the components the reference uses (the list in `UI_PARITY.md`, trimmed to what 23-25 need: start with `wa-button`, `wa-icon`, `wa-dialog`, `wa-select`, `wa-option`, `wa-tooltip`, `wa-spinner`, `wa-badge`, `wa-dropdown`/`wa-dropdown-item`, `wa-divider`, `wa-callout`, `wa-switch`, `wa-checkbox`), icons from `@mdi/js` as inline SVG paths in `ui2/lib/icons.js` (only those used). Pinned versions as in the reference (`@home-assistant/webawesome` 3.7.0, `@mdi/js` 7.4.47), recipe + licence files in `ui2/vendor/README.md`, source under `ui2/vendor/webawesome-src/` (like `ui/vendor/codemirror-src/`). Record the new dependencies in `HANDOFF.md` (build-time only, used to produce the committed bundle).
- **Shell:** app bar (own logo + working title "ESP-RS Builder", subtitle, overflow menu with "Secrets", "Settings", "About"), a content outlet, hash router (`#/`, `#/device/<id>`, `#/secrets`) with the same page-transition behaviour as the reference where it is visible, toast helper (the reference uses `sonner-js`; transcribe the small part we need), a confirm-dialog helper, a settings dialog stub (theme only), loading and error states, responsive breakpoints from `src/styles/breakpoints.ts`.
- **Server:** serve `ui2/` through the existing static handler (`static_files.rs`) under `/new/` with the same path rules; extend `GET /api/version`-style info if needed for the About dialog (add-on version from `BUILDER_VERSION` or the crate version; decide and record).
- **Branding:** own name and icon (placeholder icon is fine); no ESPHome name/logo/favicon. Add the `NOTICE` entry and `ui2/third_party/esphome-device-builder-frontend/LICENSE` (Apache-2.0 text from the reference repo) in this task.
- Docs: `ARCHITECTURE.md` ("Web UI" section: `ui2/`, the transcription rule), README (new UI is in preview at `/new/`), `CHANGELOG.md` + minor version bump, addon-check `reference.md` if paths change.
- **Out of scope:** any real screen (23-25), the old UI, protocol work.

## Constraints
- Relative URLs only; no absolute `/` paths; works under a path prefix (ingress).
- No ESPHome trademarks; licence headers kept; Apache-2.0/MIT texts shipped.
- No secrets, no YAML in `localStorage`.
- No `npm` at image build: the committed bundle is the artefact; the Docker `COPY` and the CI path filter include `ui2/`.
- Plain-JS rule: new code is ES modules with pure logic in `ui2/lib/` covered by `node --test`; DOM code stays thin.

## Verification
- `cd ui2 && node --test test/` (router, theme choice, helpers) and `node --check` on every `.js`; `cargo test --workspace` (static path rules for `/new/`) and `cargo clippy`.
- Headless Chrome (`puppeteer-core`, as in task 14): load `/new/` and `/new/` behind a simulated prefix, dark and light screenshots of the shell compared by eye with the reference screenshots in `UI_PARITY.md`; report honestly that no human looked at it and that real ingress was not tested.
- `addon-check` (version = CHANGELOG, Dockerfile, CI filter).

## Definition of Done
- Theme, Web Awesome bundle (with licences), shell, router, toast/confirm/settings helpers and `/new/` serving done and tested; NOTICE + third-party licence added; docs/CHANGELOG/version updated; `00-index.md` + `HANDOFF.md` updated (next: 17, then 23).
