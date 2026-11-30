# 25a — New UI, step 4a: the device page (open a saved device, YAML editor + forms, validate, save, diagnostics)

> First part of task 25 (split on 2026-11-30: 25a device page, 25b install + jobs, 25c secrets + settings). Needs 17, 22, 23, 24 (all DONE). Structure reference: `docs/UI_PARITY.md` ("Editor", "Form panel") and `docs/ui-prototype/src/app/editor.ts`. Old logic to port: `ui/lib/model.js`, `ui/lib/yamlpos.js`, `ui/lib/secrets.js` (completion only) with their tests, and the sync rules of `ui/app.js` (text is the source of truth).

## Goal
`#/device/<id>` opens a stored device: the YAML is shown in a CodeMirror editor, the components found in it appear in a left navigator, selecting a tile shows a form generated from the component's JSON Schema, edits in either side update the other, the server's diagnostics are shown in the editor and at the fields, and the device can be saved (`Ctrl+S`) without losing work by accident. The dashboard's Edit button and the wizard's "Open" lead here.

## Scope
- **Route and loading:** lazy route `device/:id`; loads `deviceYaml`, `boards`, `components`, `secretNames` in parallel; error states for 404 / unreachable; the dirty flag and a router guard + `beforeunload` that ask before leaving unsaved changes (dialog: Save / Discard / Cancel).
- **Pure logic in TypeScript with ported tests** (`web/src/app/device/`): `model.ts` (port of `model.js`: `fieldsFor`, `fromConfig`, `toConfig`, `toYaml`, `newInstance`, `usedPins`, `idsOf`, `catalog`, path helpers, `!secret` markers), `yamlpos.ts` (path -> line, diagnostics -> markers), `secrets.ts` (name rule, completion). Behaviour must match the old code; the old test cases are ported, not rewritten.
- **YAML pane:** CodeMirror 6 from npm in a thin standalone component (`code-editor.ts`): line numbers, YAML highlighting, lint markers from `POST /api/validate`, `!secret` autocomplete from the stored names, programmatic highlight of the selected section's lines. Text -> 300 ms -> `POST /api/parse` -> model; a syntax error locks the forms and shows the error at its line (the last good model is kept).
- **Navigator (left):** exclusive accordions *Core configuration* (tile "Device": name + board; plus singleton components present in the YAML, e.g. Wi-Fi, MQTT), *Components* (group header per kind with a count, one tile per instance with title and subtitle = `id` or `name`), *Automations* (static note: not available yet). Selecting a tile sets `?open=&section=` in the hash (task 22 `editor-state.ts`); error/warning badge on a tile when a diagnostic path starts with it; a filter box over the tiles; an "Add component" button.
- **Add component dialog:** list from `catalog()` (search, kind chips with counts, stubs greyed with the "not implemented" hint, singletons already present marked "Added"); adding appends an instance (`newInstance`) and selects it.
- **Form panel (middle):** generated from `ComponentSchema.config` by one recursive standalone `field` component: string, number/integer (min/max, default as placeholder), boolean, enum (select), `x-ref` (select of declared ids), pin (number input with the board's pin label as hint; the pinout drawing is **not** ported), `x-secret` (masked field with a secret picker: choose a stored secret, shows `!secret name`, Clear), nested objects (required: always open; optional: a switch), required marker, schema description as hint, per-field diagnostics (the first message under the field, severity colour). "Device" form: name and board (select from `/api/boards`, chips excluded only if the schema says so). "Delete section" (confirm). Empty selection shows a short board card (label, tags, More info link) and hints.
- **Layouts:** *components only / split (default) / YAML only* as three icon toggles; state in the hash query (`layout=`), forms are `inert` while the text has a syntax error.
- **Bottom bar:** *Validate* (runs and shows a count + first problems in a dialog), *Save* (`PUT /api/devices/{id}`, `Ctrl+S`, disabled when clean, shows the saved time). The stored YAML keeps the user's text exactly: it is the editor's text, not a re-emitted model, unless the user used a form (then the old rule applies: the emitter rewrites the text, comments and key order are lost; a one-time note says so).
- **Wiring:** dashboard `Edit` and the wizard's "Device created" dialog (button "Open") navigate to `#/device/<id>`; the placeholder route is removed; `StatusPill` is not needed here.
- **Out of scope (named follow-ups):** Install / build / jobs / download (25b), "Move to secrets" and inline "new secret" in the picker, secrets page and settings (25c), pinout drawing (not planned; add to 25c if the user wants it), rename from the page (dashboard does it), device logs (20), automations (15 deferred), two-tab conflict detection (needs an ETag on the server; the page only warns when the stored `modified` changed since load, using `GET /api/devices`).

## Constraints
- **New dependencies (build-time only, recorded in `HANDOFF.md` with exact versions):** `@codemirror/state|view|commands|language|autocomplete|lint|lang-yaml` at the versions of the old vendored bundle (6.7.6, 6.44.2, 6.11.2, 6.13.1, 6.20.4, 6.9.8, 6.1.3) so the editor behaves as in tasks 13/14. No other new package; no form library.
- Schemas stay the single source of truth: the page knows no component, board or field by name. Pure logic has no DOM and no Angular imports; components contain no logic that is not covered by a pure function or a component test.
- A literal secret is never logged, put in the URL or `localStorage`; the picker stores nothing itself (only `!secret name` goes into the model); relative URLs only (`ApiClient`); design rules of task 22 (sizes, borderless icon buttons, group header stronger than tile, dialog title band, thin scrollbars) apply; no ESPHome names or branding.
- Initial bundle stays under the 800 kB warning: the page and CodeMirror are in the lazy chunk of the route.
- No server change planned; if one becomes necessary (e.g. an ETag), stop and record it instead of widening this task.

## Verification
- In `web/`: `npx ng build` (no warnings; initial bundle size reported), `npx ng test --watch=false` (ported model/yamlpos/secrets specs + page component tests: load, error, select tile, edit field -> YAML, edit YAML -> form, syntax error locks forms, add/delete component, save, dirty guard).
- `cargo test --workspace` only if the server is touched (it should not be).
- Headless Chrome (`puppeteer-core`, script kept in the session scratchpad, not committed) against a local `builder-server` with a temp data dir: open a stored device, select tiles, type in a field and in the editor, see a diagnostic marker, save, reload and compare the stored YAML, narrow viewport. Say what no human looked at.
- Cannot run here: Docker image, real ingress, Firefox/Safari. Say so.

## Definition of Done
- [x] Device page works as scoped, ported tests green, `ng build` without warnings.
- [x] `ARCHITECTURE.md` section "Device page (task 25a)", `web/README.md` screens list, `docs/UI_PARITY.md` rows ticked or deferred honestly, `CHANGELOG.md` + minor version bump in `config.yaml` (0.13.0).
- [x] New dependencies and exact versions recorded in `HANDOFF.md`.
- [x] `00-index.md` (25a DONE, 25b next) and `HANDOFF.md` updated with the next-session prompt for 25b.

## Result (2026-11-30)
Done in v0.13.0 as scoped, with these deviations (all recorded in `ARCHITECTURE.md` "Device page (task 25a)" and `HANDOFF.md`): no pinout drawing; "Move to secrets" and inline new secret moved to 25c; the overwrite check compares the `modified` time (no ETag); `@lezer/highlight` was added next to the CodeMirror packages; the ported specs read the real schemas through static JSON imports and carry `@ts-nocheck`.
