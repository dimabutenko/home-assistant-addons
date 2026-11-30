# 17 — Saved devices, backend: a device store in `/data`

> **Re-planned in task 21 (`docs/UI_PARITY.md`):** this store feeds the new ESPHome-style dashboard (task 23), not the UI of task 18. Besides `{id, name, board, modified, error}` the list should also carry `board_label` (from the board schema, when the YAML names a known board) and `last_build` (`null` until task 19 fills it: `{status, finished}`); keep both optional so this task stays backend-only. References below to "task 18" mean the dashboard (23) and the device page (25).

## Goal
Device configurations survive a page reload, a browser change and an add-on restart. The server keeps one YAML file per device (like ESPHome Device Builder keeps `<name>.yaml` files) and exposes a small API to list, read, save, rename, clone and delete them. This task is the backend only; the UI is task 18.

## Scope
- **Store** (`crates/builder-server/src/devices.rs`, same style as `secrets.rs`): folder from `BUILDER_DEVICES_DIR` (image: `/data/devices`, created on start), one file `<id>.yaml` per device. `id` = `[a-z0-9][a-z0-9-]{0,62}` (same rule as the device `name`, so the file name is predictable); anything else is HTTP 400. Writes are atomic (temp file in the same folder, fsync, rename), serialised by a mutex, file mode `0600`.
- **API:**
  - `GET /api/devices` -> `[{id, name, board, modified}]` (name/board read leniently from the YAML text; an unparsable file is still listed with `name = id`, `board = null`, `error = true`), sorted by `modified` descending.
  - `GET /api/devices/{id}` -> the YAML text (`text/plain`, `Cache-Control: no-store`), 404 when missing.
  - `PUT /api/devices/{id}` -> body = YAML text (<= `MAX_YAML_BYTES`), creates or replaces; **drafts are allowed**: the text is stored even when it does not validate or parse (the user must be able to save half-done work); 204.
  - `POST /api/devices/{id}/rename` body `{"to": "<new id>"}` (409 if the target exists, 404 if the source is missing) and `POST /api/devices/{id}/clone` body `{"to": "<new id>"}` (same errors); `DELETE /api/devices/{id}` (404 when missing).
  - All routes sit behind the existing peer guard (task 14) and the body limit.
- **Safety:** at most 200 devices and 8 MiB in total (HTTP 413 beyond); ids are never joined to a path before validation (no `..`, no separators, no case folding tricks on Windows: ids are lowercase only); a stray non-`.yaml` file in the folder is ignored.
- **Docs:** `ARCHITECTURE.md` (new "Device store" section, `/data` layout), README (where devices live, that they are included in add-on backups and that literal passwords typed into a device are stored in plain text: use `!secret`), `CHANGELOG.md` + minor version bump, Dockerfile env `BUILDER_DEVICES_DIR=/data/devices` (not in `backup_exclude`).
- **Out of scope:** any UI (task 18); build history (task 19); versioning/undo of a device; import/export of a whole folder; multi-user locking (last write wins, the UI warns in task 18).

## Constraints
- Single source of truth stays the YAML text (task 13): the server never rewrites or normalises a device file, it stores the bytes it got.
- Persistent data in `/data` only; no secrets are read or written here (secret *values* stay in the secrets store).
- No new dependency (std + the existing crates); record any exception in `HANDOFF.md`.
- Host crates only; `firmware/` untouched.

## Verification
- `cargo test --workspace`: new tests in `crates/builder-server/tests/api.rs` and unit tests of the store: create / read back byte for byte / list order / rename / clone / delete, invalid ids (`../x`, `A`, empty, 64+ chars, `con`-style names are fine but `..` is not), 404 / 409 / 413 cases, a draft that does not parse is stored and listed with `error: true`, atomic write leaves no `.tmp` file, a second store instance on the same folder sees the data (restart).
- `cargo clippy --workspace --all-targets` clean; `addon-check` skill (version = CHANGELOG, Dockerfile env, CI path filter).
- Cannot run here: Docker image, real `/data` volume, Windows file-mode `0600`; say so in `HANDOFF.md`.

## Definition of Done
- Store, API and tests implemented; docs, CHANGELOG, `config.yaml` version updated.
- `docs/tasks/00-index.md` and `HANDOFF.md` updated; the next-session prompt points to task 18.
