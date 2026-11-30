# ESP-RS Builder web UI (Angular)

Angular 22 + Angular Material 22 (Material 3), standalone components, signals, strict TypeScript, SCSS. Served by the add-on at `/` (the old `ui/` was removed in task 26). See `../ARCHITECTURE.md` ("Web UI foundation") and `../docs/UI_PARITY.md`.

## Commands (run in this folder; Node 22.22.3+ / 24.15+ / 26+)
- `npm ci` - install the exact locked versions.
- `npx ng build` - production build into `dist/` (`<base href="./">`, hashed files). Budgets: initial 850 kB warning (800 until task 20) / 1.5 MB error (raised on purpose from the 500 kB / 1 MB defaults: Angular Material + router are about 650 kB raw; the code editor of task 25 needs the room).
- `npx ng test --watch=false` - unit tests (vitest + jsdom).
- `npx ng serve` - dev server on :4200; `/api` and `/ws` are proxied to a local `builder-server` on `127.0.0.1:8099` (`proxy.conf.json`). Run the server with `BUILDER_WEB_DIR=web/dist` to serve the build at `/` instead.

## Rules that keep it working under Home Assistant ingress
- Hash routing only (`withHashLocation`); `<base href="./">`; never an absolute URL. The API root is `new URL('./', document.baseURI)` because the app is served at `<prefix>/`.
- The only thing stored in `localStorage` is a view preference (theme). Never YAML, never secrets.
- The UI knows no component or board by name: everything comes from `/api/boards` and `/api/components`.
- No ESPHome name, logo, favicon or text; structure only.

## Design rules (applied through tokens in `src/styles.scss` and the pieces in `src/app/shared/`, not per screen)
1. **One size scale:** control height 36 px (buttons, search field, toggles; 32 px only inside tables), text never below 13 px, captions 12 px, body 14 px, section titles 16-18 px.
2. **Icon buttons have no border:** `mat-icon-button`, 36 px hit area, 20 px icon, centred on the same line as text buttons.
3. **Hierarchy:** `app-group-header` (18 px, uppercase, underlined) is stronger than the `app-tile` (14 px) inside it.
4. **Dialogs:** title band at least 56 px with an 18 px title; a tile without a description keeps the compact height.
5. **Scrollbars:** thin, and never clipped by rounded corners: put a `.ui-scroller` inside a `.ui-rounded-scroll` container (the container clips, the scroller has a gutter).
6. The accordion navigator keeps the look of the reviewed prototype (`../docs/ui-prototype/`); only the sizes above are tuned.

`#/kit` shows every shared piece on one page; use it to look at a change in a browser.

## Screens
- `src/app/pages/dashboard*.ts` - the Devices dashboard (`#/`, task 23); pure logic in `dashboard-logic.ts` with its spec. The URL query holds the view state (`view`, `q`, `sort`, `dir`, `state`, `board`).
- `src/app/pages/wizard*.ts` - the Create device wizard (`#/new`, task 24; lazy-loaded); pure logic in `wizard-logic.ts` (board filter, name, Wi-Fi secrets, starter YAML) with its spec.
- `src/app/device/` - the device page (`#/device/<id>`, task 25a; lazy-loaded with CodeMirror): `device.ts|html|scss` (page), `field.ts` (recursive schema-driven field), `code-editor.ts` (CodeMirror 6 wrapper), pure logic in `model.ts`, `yamlpos.ts`, `secrets.ts`, `nav-logic.ts` with their specs (the first three are ports of the old `ui/lib/`; the ported specs carry `@ts-nocheck`, typing of their fixtures is deferred). The URL query holds `open`, `section`, `layout`.
- `src/app/build/` - install and jobs (`#/device/<id>` bottom bar and the dashboard menu, task 25b): `build-actions.ts` (entry point), `install-dialog.ts`, `jobs-dialog.*` (live log, history), `flash.ts` (Web Serial with `esptool-js` 0.7.1, lazy chunk), pure `ansi.ts`, `build-logic.ts` with specs.
- `src/app/build/logs-dialog.*`, `serial-monitor.ts`, `log-logic.ts` - the device Logs dialog (task 20; lazy chunk opened by `BuildActions.logs`; read-only Web Serial monitor with reconnect, level / text filter, pause, download) with specs.
- `src/app/pages/secrets*.ts|html|scss` - the Secrets page (`#/secrets`, task 25c; lazy-loaded); `src/app/shared/prefs.service.ts` keeps the default device-page layout (the only other `localStorage` key besides the theme); the secret picker additions live in `src/app/device/field.*`.
