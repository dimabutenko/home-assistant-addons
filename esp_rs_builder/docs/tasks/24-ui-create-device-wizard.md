# 24 — New UI, step 3: the "Create device" wizard and board picker

> Needs 22 and 23. Reference: `components/wizard`, `onboarding-wifi-dialog` of the frontend `0.1.399`; screenshot `wizard-board-picker.png` (see `docs/UI_PARITY.md`).

## Goal
Creating a device works like in the ESPHome Device Builder: a full-screen/dialog flow with a searchable **board picker** (chip-family chips, featured boards, board cards with tags), a name step, an optional Wi-Fi step, and a created device that opens in the editor.

## Scope
- **Board picker:** data from `GET /api/boards` (schemas: chips and boards, `label`, `description`, source URLs, `chip_base`). Search box, filter chips generated from the chips present in the schemas (today ESP32-C6, ESP32-S3; the reference shows more families: only ours are shown), "Featured" = boards flagged in the schema (add an optional `featured: true` and `tags: [...]` to board schema if absent: schema change recorded, loader/validator updated and tested), card layout, tags as pills, "More info" opens the board's source URL. **Dropped:** "Connect your board" auto-detection and "I don't know what board I have" (later, needs Web Serial identification).
- **Name step:** device name (id rule of task 17: `[a-z0-9][a-z0-9-]{0,62}`), friendly name optional; live validation, conflicts with an existing device shown before saving.
- **Wi-Fi step (adapted from the reference):** pick existing secrets for SSID/password or enter new ones (stored through `PUT /api/secrets/{name}` as `wifi_ssid` / `wifi_password`, never written to the YAML as literals); "Skip" allowed.
- **Create:** builds the starter YAML from the chosen board (the same skeleton the old UI produces: board, wifi referencing `!secret`, a status LED if the board has `onboard[]` entries; keep this logic in a pure helper with tests), `PUT /api/devices/{id}` (task 17), then navigates to `#/device/<id>` (task 25; before it exists, to the old editor via a link or a notice).
- Replaces the minimal create dialog of task 23.
- Docs: `ARCHITECTURE.md`, README, `CHANGELOG.md` + minor version bump, `UI_PARITY.md` checklist.
- **Out of scope:** auto-detect board over serial, importing a project/URL, adopting devices, project templates other than the plain skeleton.

## Constraints
- Board facts only from `schemas/`; no board hard-coded in the UI.
- The wizard never writes a literal password into a device YAML or `localStorage`; transcribed files keep headers; relative URLs.

## Verification
- `node --test` (starter-YAML helper, filters, name rules), `cargo test --workspace` for the schema/loader change (`featured`/`tags`), `cargo clippy`, `node --check`.
- Headless Chrome: open the wizard, filter and search, pick a board, create, check the stored YAML (`!secret` for Wi-Fi, no literal), dark/light and narrow screenshots vs `wizard-board-picker.png`; say what no human looked at.

## Definition of Done
- Wizard creates stored devices from the picker with the secrets-based Wi-Fi step, schema additions tested, docs/CHANGELOG/version updated, `00-index.md` + `HANDOFF.md` updated (next: 19, then 25).
