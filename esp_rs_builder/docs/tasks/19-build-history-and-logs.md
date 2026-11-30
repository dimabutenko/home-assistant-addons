# 19 — Build history and logs per device

> **Re-planned in task 21:** the backend part stays as written. The UI part ("Builds panel") becomes the copied **jobs dialog and install dialog** of task 25b and the build-status column of the dashboard (task 23); the status must be exposed in `GET /api/devices` as `last_build`.

## Goal
Builds are no longer lost when the page is reloaded or the add-on restarts. For every saved device the user can see its recent builds (time, status, duration, size), read the full log of any of them, download or flash the firmware of the last successful build without rebuilding, and see why a build failed after coming back later.

## Scope
- **Persistence** (`crates/builder-server/src/jobs.rs`, `runner.rs`): a build request names its device (`POST /api/build?device=<id>`, optional; without it the build stays anonymous and is pruned as today). Each finished job writes `meta.json` (`id`, `device`, `status`, `started`, `finished`, `duration_s`, `firmware_size`, board, version of the add-on) and `build.log` (the already redacted lines, capped at the in-memory limit) next to its artifact. Jobs interrupted by a restart are marked `failed (interrupted)` on start. Keep the last N builds per device (default 10) and the last successful firmware per device; global cap on disk (e.g. 1 GiB of artifacts), oldest first. Nothing in `meta.json`/`build.log` may contain a secret value (same redaction as the live log; test it).
- **Location decision (record in `HANDOFF.md`):** logs and metadata are small and useful in backups, firmware images are large. Recommended: logs/meta in `/data/builds/<device>/<job>/` (backed up), firmware images in `/data/work/artifacts/` (already excluded from backups). Check `backup_exclude` in `config.yaml` accordingly.
- **API:** `GET /api/devices/{id}/builds` (newest first), `GET /api/jobs/{id}/log` (text, no-store), `GET /api/jobs/{id}/firmware.bin` keeps working for stored jobs, `DELETE /api/jobs/{id}`; the build WebSocket still streams live and, for a finished job, replays the stored log.
- **UI:** a **Builds** panel in the editor for the open device: list with status badges, **View log** (loads into the existing log pane), **Download .bin**, **Flash** (Web Serial, from a stored image), **Delete**; after a reload the panel shows the build that was running or the last one. The status line after a build links to its entry.
- **Docs:** `ARCHITECTURE.md` (job storage, retention), README (history, where logs live, retention numbers), `CHANGELOG.md` + minor version bump.
- **Out of scope:** device runtime logs (task 20), comparing builds, build queue (still one build at a time), exporting history.

## Constraints
- Builds still start from the stored device text (task 18) plus the secrets store; the firmware ELF/`generated.rs` with real credentials stays out of backups (known limitation: record what is pruned and when).
- Persistent data in `/data` only; no new dependency without a `HANDOFF.md` note; `firmware/` untouched.
- A corrupt or missing `meta.json` must not break the list (skip with a warning).

## Verification
- `cargo test --workspace`: restart simulation (new `Jobs` over the same folder lists old builds), interrupted job marking, retention (11th build removes the oldest, last successful image kept), size cap, log replay for a finished job, redaction test (a secret value never appears in `build.log`/`meta.json`), 404s.
- `cd ui && node --test test/` for the pure parts (list formatting, duration, size) and `node --check` on every `.js`; `cargo clippy --workspace --all-targets`; `addon-check`.
- Browser (headless Chrome, say honestly if not run): build with the fake runner or a real short build, reload, history and log are still there.
- Cannot run here: a real full build on the add-on image, Docker, disk behaviour on a real `/data`; flashing a stored image on hardware.

## Definition of Done
- Persistent history, API, UI panel and tests implemented; docs/CHANGELOG/version updated.
- `docs/tasks/00-index.md` and `HANDOFF.md` updated; the next-session prompt points to task 20 only if the user wants it.

## Result
Done in v0.12.0 (backend, API, API client; design in ARCHITECTURE.md "Build history (task 19)"). Deviations: the UI part (Builds panel) is not built here, it belongs to task 25b and the dashboard pill; the old ui/ is unchanged. Locations as recommended: logs/records in /data/builds, images in /data/work/artifacts (already excluded from backups). A device delete removes its history and a rename moves it. The build failure line is now redacted too. Not run: a real build on the add-on image, Docker, a real /data, browser check (no UI change).
