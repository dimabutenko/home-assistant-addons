# 18 — (SUPERSEDED by 22-25) Saved devices, UI: device list, open, save, new, clone, delete

> **SUPERSEDED (task 21, 2026-11-30):** the device list, open/save/new/clone/delete UI is built as part of the new ESPHome-style UI: dashboard = task 23, wizard = task 24, device page (save, unsaved guard, `#/device/<id>`) = task 25. Do not implement this file; reuse its ideas (URL hash, unsaved-changes guard, name = id rename prompt) in those tasks.

## Goal
The user starts on a **Devices** list (like the ESPHome Device Builder dashboard), opens a device to edit it in the existing editor, saves it, and can come back later to finish it. There is no "lost work" path: unsaved changes are always visible and guarded.

## Scope
- **Devices screen** (`ui/`): a list of saved devices from `GET /api/devices` (name, board, last modified; a broken file shows an "unreadable YAML" badge but can still be opened in the code view). Actions: **New device** (name + board, then the editor), **Open**, **Clone**, **Rename**, **Delete** (confirmation), plus **Import** (pick a local `.yaml` file) and **Export** (download the open device as `<id>.yaml`).
- **Editor integration** (`ui/app.js` and a small `ui/lib/devices.js` for the pure parts): the open device id lives in the URL hash (`#device=<id>`, relative, ingress-safe) so a reload or a bookmark returns to it; the last opened id is also remembered in `localStorage` (the id only, never YAML). Header shows the device name, a **Save** button and an "unsaved changes" dot; `Ctrl+S` saves. Saving = `PUT /api/devices/{id}` with the current text (drafts that do not validate are saved too, with a short note "saved with errors"). Leaving (another device, back to the list, closing the tab: `beforeunload`) with unsaved changes asks first. If the file changed on the server since it was loaded (compare `modified`/a hash from `GET`), Save asks before overwriting.
- **Name = id:** changing `name:` in the YAML of a saved device offers "rename the saved file too" (calls rename) instead of silently creating a second device.
- **Build is per device:** Build/Flash act on the open device; an unsaved device is saved first (prompt) so a build is always reproducible from a stored file.
- **Docs:** `ARCHITECTURE.md` ("Web UI" section), README (workflow: create, save, come back), `CHANGELOG.md` + minor version bump.
- **Out of scope:** autosave/drafts in the browser, folders/tags, search over contents, sharing, multi-user conflict resolution beyond the overwrite prompt, build history (task 19).

## Constraints
- Reuses the task 13 editor and sync rules (text = source of truth); relative URLs only; no secret values anywhere in this flow; no new dependency (record any exception in `HANDOFF.md`).
- `localStorage` may hold the view mode and the last device id only.
- Works when the server store is empty (first run) and when the list request fails (clear error, the editor still works unsaved, with a warning that nothing can be saved).

## Verification
- `cd ui && node --test test/`: pure parts (hash <-> id parsing, id validation/suggestion from a name, "unsaved" comparison, import file name -> id, rename-offer rule) and `node --check` on every `.js`.
- `cargo test --workspace` only if the server changes.
- Browser (headless Chrome via `puppeteer-core`, say honestly if not run): first run shows an empty list; New -> edit -> Save -> reload keeps it; unsaved dot and the leave prompt; Clone, Rename, Delete; Import/Export round trip; a stale-overwrite prompt using a second page.
- Cannot run here: ingress path behaviour of the hash routing on a real Home Assistant.

## Definition of Done
- Devices screen, save/open flow and guards implemented, tests pass, docs/CHANGELOG/version updated.
- `docs/tasks/00-index.md` and `HANDOFF.md` updated; the next-session prompt points to task 19.
