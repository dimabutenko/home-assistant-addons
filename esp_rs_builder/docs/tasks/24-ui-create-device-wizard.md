# 24 — New UI, step 3: the "Create device" wizard and board picker (Angular Material)

> Needs 22 and 23. Structure reference: `docs/UI_PARITY.md` (wizard rows) and the reference screens captured on 2026-11-30: dialog "How would you like to create your project?" with "Create new project" and "Advanced set up options", then a full-screen "Select your board" with search, chip-family filter chips, "Featured" and "Other boards" cards.

## Goal
Creating a device works like in the ESPHome Device Builder: a guided flow with a searchable **board picker**, a name step, an optional Wi-Fi step, and a created device that opens in the editor.

## Scope
- **Entry dialog:** "How would you like to create your project?" with *Create new project* and a collapsed "Advanced set up options" (import a local `.yaml` by file picker or drag and drop, one file; bundles are out of scope).
- **Board picker:** data from `GET /api/boards` (chips and boards of `schemas/`: `label`, `description`, source URLs, `chip_base`). Search box, filter chips generated from the chips present in the schemas, "Featured" and "Other boards" sections, cards with image placeholder, tags as chips, "More info" opens the board's source URL. Add optional `featured: true`, `tags: [...]` and `image` to the board schema if absent (schema change recorded, loader/validator updated and tested). **Dropped:** "Connect your board" auto-detection and "I don't know what board I have" (later, needs Web Serial identification).
- **Name step:** device name (id rule of task 17: `[a-z0-9][a-z0-9-]{0,62}`), optional friendly name; live validation and conflict check with existing devices.
- **Wi-Fi step:** pick existing secrets for SSID/password or enter new ones (stored through `PUT /api/secrets/{name}` as `wifi_ssid` / `wifi_password`, never written into the YAML as literals); "Skip" allowed.
- **Create:** starter YAML from the chosen board (pure TypeScript helper with tests: board, wifi with `!secret`, status LED when the board has `onboard[]` entries), `PUT /api/devices/{id}` (task 17), then navigate to `#/device/<id>` (task 25a; before it exists, show the YAML in a dialog with a note).
- Replaces the minimal create dialog of task 23. Design rules of task 22 apply; the card without a description must not be oversized (rule 4).
- Docs: `ARCHITECTURE.md`, README, `CHANGELOG.md` + minor version bump, `UI_PARITY.md` checklist.
- **Out of scope:** auto-detect board over serial, importing projects/URLs, adopting devices, project templates other than the plain skeleton.

## Constraints
- Board facts only from `schemas/`; no board hard-coded in the UI. The wizard never writes a literal password into a device YAML or `localStorage`; relative URLs.

## Verification
- `ng test` (starter-YAML helper, filters, name rules), `ng build`; `cargo test --workspace` and `cargo clippy` for the schema/loader change; headless Chrome: open the wizard, filter and search, pick a board, create, check the stored YAML (`!secret`, no literal), narrow viewport. Say what no human looked at.

## Definition of Done
- Wizard creates stored devices from the picker with the secrets-based Wi-Fi step, schema additions tested, docs/CHANGELOG/version updated, `00-index.md` + `HANDOFF.md` updated (next: 19, then 25a).

## Result (2026-11-30)
Done in v0.11.0. Deviations from the spec, all recorded in `ARCHITECTURE.md` ("Create-device wizard (task 24)"): the entry "dialog" is a panel of the wizard page; no friendly-name field (no schema key to hold it); the LED is a `switch` on the user LED, not `status_led` (an unbuildable stub); the finish step shows a "Device created" dialog with the YAML until task 25a; `url` was added next to `featured` / `tags` / `image`.
