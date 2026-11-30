# 26 — Make the new UI the only UI and remove the old `ui/`

## Goal
After 22-25 reach parity, `ui2/` is served at `/`, and the old single-page UI and everything only it needs are gone.

## Scope
- Parity gate: the checklist in `docs/UI_PARITY.md` is complete for every "keep/adapt" row (or the row is explicitly deferred by the user); the user has used the new UI on the real add-on.
- Serve `ui2/` at `/` (rename the folder to `ui/` or change the static root, decide and record), drop the `/new/` path, keep the peer guard and path rules.
- Remove the old `ui/` pages, `ui/vendor/` files no longer used (keep CodeMirror and esptool-js if the new UI uses them; move them if the folder is renamed), old tests; keep pure helpers that moved to the new UI with their tests.
- Update Dockerfile `COPY`, CI path filter, `addon-check` `reference.md`, README (screens, workflow), `CHANGELOG.md` + minor version bump, `ARCHITECTURE.md` ("Web UI" section rewritten, task 13 note about the editor updated).
- **Out of scope:** new features.

## Constraints
- No regression in secrets handling, peer guard, relative URLs; no dangling references to removed files (grep before deleting).

## Verification
- `cargo test --workspace`, `cargo clippy`, `cd ui && node --test test/` (new location), `node --check` on every `.js`, `addon-check`; headless-Chrome smoke test of every route; Docker image and real ingress reported as not verified.

## Definition of Done
- Old UI removed, new UI served at `/`, docs/CHANGELOG/version updated, `00-index.md` + `HANDOFF.md` updated (next: none, or 20 if not done).
