# 26 — Make the Angular UI the only UI and remove the old `ui/`

## Goal
After 22-25 reach parity, the Angular app (`web/`) is served at `/` and the old single-page UI and everything only it needs are gone.

## Scope
- Parity gate: the checklist in `docs/UI_PARITY.md` is complete for every "keep/adapt" row (or the row is explicitly deferred by the user); the user has used the new UI on the real add-on.
- Serve `web/dist` at `/` (drop the `/new/` path, keep the peer guard and path rules); remove `BUILDER_UI_DIR`-style leftovers if any.
- Remove the old `ui/` (pages, `vendor/` with CodeMirror/esptool-js bundles, old tests); the pure logic already lives in TypeScript in `web/` with its tests; remove `docs/ui-prototype/` (or keep it with a "historical" README if the user wants it).
- Update Dockerfile `COPY`, CI path filter, `addon-check` `reference.md`, README (screens, workflow), `CHANGELOG.md` + minor version bump, `ARCHITECTURE.md` ("Web UI" rewritten; the task 13 notes about the vendored editor updated).
- **Out of scope:** new features.

## Constraints
- No regression in secrets handling, peer guard, relative URLs; no dangling references to removed files (grep before deleting).

## Verification
- `cargo test --workspace`, `cargo clippy`, `ng test`, `ng build`, `addon-check`; headless-Chrome smoke test of every route; Docker image and real ingress reported as not verified.

## Definition of Done
- Old UI removed, Angular UI served at `/`, docs/CHANGELOG/version updated, `00-index.md` + `HANDOFF.md` updated (next: none, or 20 if not done).

## Result (2026-11-30)
- Done: `ui/` removed (22 tracked files; `docs/ui-prototype/` kept, it is the design reference named in `web/README.md`); `static_files.rs` serves only `web_dir` at `/` (no `/new` prefix, no redirect); `AppState::with_ui_dir`, `ui_dir` and `BUILDER_UI_DIR` removed; API base in `web/src/app/api/api.ts` is now `./` instead of `../`; Dockerfile (`COPY ui/`, `BUILDER_UI_DIR`), `.dockerignore`, `.gitignore`, docs (`ARCHITECTURE.md`, `README.md`, `CLAUDE.md`, `docs/PORTING.md`, `docs/UI_PARITY.md`, `web/README.md`), `CHANGELOG.md` + `config.yaml` 0.16.0, addon-check `reference.md`. The CI path filter (`esp_rs_builder/**/*`) needed no change. The two server tests for the static files were merged into `serves_web_ui_at_root_and_reports_version`.
- Dropped on purpose: the SVG pinout (`ui/lib/pinout.js`) and task 16 depends on it (needs a new drawing in `web/`).
