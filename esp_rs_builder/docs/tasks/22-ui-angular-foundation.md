# 22 — New UI, step 1: Angular + Angular Material foundation, design rules, app shell

> Decision (user, 2026-11-30, after reviewing the prototype in `docs/ui-prototype/`): the new UI is an **Angular (TypeScript) + Angular Material** application that copies the **structure** of the ESPHome Device Builder (dashboard of device cards; editor with a left navigator of accordions, a form panel and a YAML pane in three layouts), **not** its markup, CSS or controls. Read `docs/UI_PARITY.md` (inventory, structure of the reference, screen status) first. This replaces the earlier plain-JS/Web Awesome plan.

## Goal
A new front end project that builds, is served by the add-on next to the old UI, and has the shell every screen needs: theme and design rules (fixing the inconsistencies found in the prototype review), app bar, hash routing, typed API client, shared UI pieces. No real screen yet (23-25). The old `ui/` is untouched.

## Scope
- **Project:** new Angular workspace in `web/` (standalone components, signals, strict TypeScript, SCSS, Material 3 theme), created with the Angular CLI at the versions of the prototype (Angular 22.3, Material 22, TypeScript 6; pin through `package-lock.json`, record the exact versions in `HANDOFF.md`). Start from `docs/ui-prototype/` (port components, do not paste blindly). Unit tests with the CLI's default runner; lint with the CLI's default setup if it ships one.
- **Ingress-safe by construction:** hash routing (`withHashLocation`), `<base href="./">` build (`--base-href ./`), only relative API URLs, WebSocket URL derived from `location`. Routes: `#/` (dashboard), `#/device/<id>`, `#/new` (wizard), `#/secrets`; the state of the editor (open accordion, selected section, layout) lives in the hash query like the reference (`?open=…&section=…&layout=…`).
- **Build and serving:** production `ng build` into `web/dist`; the server serves it at `/new/` through the existing static handler (new env `BUILDER_WEB_DIR`, same path rules as `ui/`, SPA fallback only for hash-less `index.html`); Docker multi-stage: a Node stage (`npm ci`, `ng build`, pinned Node image of the LTS the Angular version requires) and the final image copies only the `dist` output. Dockerfile `COPY`, CI path filter (`web/**`) and `addon-check` `reference.md` updated. Local dev: `ng serve` with a `proxy.conf.json` to a local `builder-server`.
- **Design rules (from the prototype review, applied everywhere; written down in `web/README.md` and implemented as shared tokens/components, not per-screen overrides):**
  1. **One size scale.** Control height 36 px (search field, buttons, toggles share it; dense 32 px only in tables), minimum text 13 px (counters and secondary buttons such as "Select multiple" must not be tiny), captions 12 px, body 14 px, section titles 16-18 px. No control that is visibly bigger or smaller than its neighbours.
  2. **Icon buttons have no border** (`mat-icon-button`, 36 px hit area, 20 px icons) and are vertically centred with text buttons next to them (card actions, editor footer: more / install / save).
  3. **Hierarchy:** a group header (e.g. `SENSOR 1`) is visually stronger and larger than the tiles inside it; tiles are the smaller level.
  4. **Dialogs:** a taller title band (min 56 px, 18 px title); cards without a description do not stretch (same compact height), cards with one stay as they are.
  5. **Scrollbars:** thin custom scrollbar, never clipped by rounded corners (the scroll container sits inside the rounded container with padding, or the container clips with `overflow: clip`/`border-radius` on the scroller itself).
  6. Accordion/navigator look as in the prototype (the user liked it); only the sizes above are tuned.
- **Shared pieces:** app bar (own brand name "ESP-RS Builder" and an own icon; no ESPHome name/logo/favicon), `Tile`, `GroupHeader`, `StatusPill`, confirm dialog, snackbar helper, settings dialog (theme: dark / light / system; stored in `localStorage` as a view preference), About (add-on version from the server).
- **Typed API client** (`web/src/app/api/`): `boards`, `components`, `filters`-free (deferred), `validate`, `parse`, `secrets`, `build`/`jobs` with the response types written by hand from `ARCHITECTURE.md` (no code generator); `devices` is added in 23.
- Docs: `ARCHITECTURE.md` ("Web UI": Angular, hash routing, serving, build stage), `README.md` (new UI preview at `/new/`, how to develop), `CHANGELOG.md` + minor version bump, `HANDOFF.md` (new dependencies: Angular, Angular Material, RxJS, Node build stage).
- **Out of scope:** any real screen, removing `ui/`, device store (17), schema-driven forms (25a).

## Constraints
- Single source of truth stays `schemas/`; the UI knows no component or board by name.
- No secrets or YAML in `localStorage` (view preferences only); relative URLs only; peer guard unchanged.
- ESPHome name/logo/favicon/text are not used; nothing is copied from the ESPHome frontend source (structure only, from screenshots and the running reference).
- The image build needs Node only in the build stage; the runtime image stays free of Node/npm.

## Verification
- In `web/`: `npm ci`, `ng build` (production, no budget errors; adjust budgets deliberately and note them), `ng test`, lint if configured; `cargo test --workspace` (static path rules for `/new/`) and `cargo clippy --workspace --all-targets`; `addon-check`.
- Headless Chrome (`puppeteer-core`, as in task 14): `/new/` loads with no console errors, also behind a simulated path prefix; check the design rules on the shell (heights, no borders on icon buttons). The Docker multi-stage build and real ingress cannot be run here: say so.

## Definition of Done
- `web/` builds and is served at `/new/`; design rules implemented as tokens/shared components; shell, routing, API client, settings/About done and tested; docs/CHANGELOG/version/HANDOFF updated; `00-index.md` updated (next: 17, then 23).
