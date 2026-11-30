# 23 — New UI, step 2: the Devices dashboard (Angular Material)

> Needs 17 (device store API) and 22 (Angular foundation and design rules). Structure reference: `docs/UI_PARITY.md` (dashboard section) and the prototype `docs/ui-prototype/src/app/dashboard.ts` (the user judged the dashboard "good" apart from the size/border issues, which are the design rules of task 22). Supersedes task 18.

## Goal
The start screen is the ESPHome-style **Devices dashboard** over our saved devices: cards and table views, search, build state, per-card actions with a context menu, bulk selection and the "Create device" button (the wizard itself is task 24).

## Scope
- **Data:** `GET /api/devices` of task 17 (`id`, `name`, `board`/`board_label`, `modified`, `error`, `last_build {status, finished}`). No online/offline and no IP (nothing can be discovered without mDNS): the status pill shows the **build state** (Never built / Building / Built / Build failed) with the prototype's colours; "unreadable YAML" is an extra warning pill.
- **Toolbar:** search (name/id/board, client side), view toggle (cards, table), "Filters" (by build state and board), all at the shared control height (rule 1 of task 22); the `5 devices` counter and "Select multiple" at the 13 px minimum.
- **Cards:** name, file name (monospace), pill, board line; actions row: **Edit** (primary), Install (only when a firmware image exists, task 19/25b), Logs (hidden until task 20), and a context menu (`mat-menu`) with Download YAML, Rename, Clone, Validate, Delete, plus Build / Download firmware once task 19 exists. Icon buttons borderless (rule 2).
- **Table view:** sortable columns (name, board, state, modified), dense rows (32 px), same row actions.
- **Select mode:** multi-select and bulk delete (confirm dialog); other bulk actions are dropped.
- **Dialogs:** confirm (delete), rename and clone (name rule of task 17, live conflict check), Material dialogs per rule 4.
- **Create device button:** floating extended button; navigates to `#/new` (task 24); until 24 exists it opens a minimal dialog (name + board select from `GET /api/boards`) that creates a skeleton device through `PUT /api/devices/{id}`.
- **Refresh:** re-fetch on focus and after each action; no polling.
- URL state: `#/?view=table&q=…` like the reference.
- Docs: `ARCHITECTURE.md`, README, `CHANGELOG.md` + minor version bump; the parity checklist row in `UI_PARITY.md` ticked honestly.
- **Out of scope:** wizard (24), editor (25), build history details (19), logs (20), columns picker, discovery, archive, labels.

## Constraints
- Design rules of task 22 apply (sizes, borderless icon buttons, scrollbars); relative URLs; peer guard; no YAML/secrets in `localStorage` (view preference only).
- No new dependency beyond Angular/Material/RxJS; record any exception in `HANDOFF.md`.

## Verification
- `ng test` for the pure parts (filtering, sorting, state mapping, URL state) and component tests for the card actions; `ng build`; `cargo test --workspace` only if the server changed.
- Headless Chrome with a local `builder-server` and a temp data folder: seed devices, check cards/table, search, filters, rename/clone/delete flows, bulk delete, empty state, narrow viewport; the design rules (control heights, borderless icon buttons). Say what a human did not look at.

## Definition of Done
- Dashboard works on real stored devices in both views with the listed actions; tests pass; docs/CHANGELOG/version updated; `00-index.md` + `HANDOFF.md` updated (next: 24).
