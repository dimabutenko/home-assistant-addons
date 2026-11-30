# 23 — New UI, step 2: the Devices dashboard

> Needs 17 (device store API) and 22 (theme, shell). Reference screens: `pages/dashboard`, `components/dashboard`, `components/device-card*`, `select-bar`, `confirm-dialog`, `rename-device-dialog`, `clone-device-dialog` of the frontend `0.1.399`; screenshot `dashboard-table.png` (see `docs/UI_PARITY.md`). Supersedes task 18.

## Goal
The start screen of the new UI is the ESPHome-style **Devices dashboard** over our saved devices: a table view and a card view, search, status, row actions, overflow menu, bulk selection, and the "Create device" button (the wizard itself is task 24).

## Scope
- **Data:** `GET /api/devices` of task 17. Fields needed (task 17 adds them if missing): `id`, `name`/title, `board` (id and label), `modified`, `error` (unreadable YAML), `last_build` (`status`, `finished`, filled in by task 19; absent before it). No online/offline or IP: our devices cannot be discovered (decision in `UI_PARITY.md`); the status column shows the **build state** (never built / building / last build ok / failed) with the same dot styling as the reference, and the IP column is **dropped** (columns picker shows only what exists).
- **Views:** table (sortable columns, sticky header, same row height/typography) and grid of cards; the choice is a view preference in `localStorage`; the search box filters by name/id/board (client side); empty state ("No devices yet" with the Create device button), loading and error states as in the reference.
- **Row/card actions (adapted):** Edit (-> `#/device/<id>`), Install (opens the install dialog of task 25; before it exists the button is hidden), Logs (task 20; hidden until then), overflow menu: Rename, Clone, Delete (all with the reference's confirm/rename/clone dialogs, calling task 17's routes), Download YAML. **Dropped:** "Visit web interface", validate/clean/OTA entries, archive, labels, "Discovered devices" banner.
- **Select mode + bulk actions:** select several, bulk delete (confirm). Others dropped.
- **Create device button:** navigates to `#/new` (task 24); until 24 exists it opens a minimal dialog (name + board select from `GET /api/boards`) that creates an empty-skeleton device through `PUT /api/devices/{id}`; 24 replaces it.
- **Refresh:** re-fetch on window focus and after each action; no polling.
- Docs: `ARCHITECTURE.md`, README, `CHANGELOG.md` + minor version bump; `UI_PARITY.md` parity checklist row for this screen ticked honestly.
- **Out of scope:** wizard (24), editor/device page (25), build history (19), logs (20), columns picker beyond the existing columns, discovery.

## Constraints
- Same invariants as before: peer guard on every route, relative URLs, no secrets/YAML in `localStorage` (device ids and view preferences only), no ESPHome branding, transcribed files keep headers.
- No new dependency; reuse the Web Awesome bundle (add components to it only if needed and say so).

## Verification
- `node --test` for the pure parts (sorting, filtering, view state, build-state mapping), `node --check`; `cargo test --workspace` only if the server changed.
- Headless Chrome with a local `builder-server` and a temp data folder: seed 3 devices, check table and card views, search, sort, rename/clone/delete flows, bulk delete, empty state, dark/light screenshots, narrow viewport; compare by eye with `dashboard-table.png`. State what a human did not look at.

## Definition of Done
- Dashboard works on real stored devices in both views with the listed actions, tests pass, docs/CHANGELOG/version updated, `00-index.md` + `HANDOFF.md` updated (next: 24).
