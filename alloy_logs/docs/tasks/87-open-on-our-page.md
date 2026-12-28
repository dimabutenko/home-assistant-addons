# 87 — The add-on opens on the pipeline page (release 0.36.0)

**Goal:** opening the add-on shows our page; the Alloy UI stays reachable.

## Scope
`nginx.conf` (`/` redirects to `pipeline/`), the two links of the top bar (`web/src/app.ts`), `tests/test_addon.py`,
`config.yaml` 0.36.0, `CHANGELOG.md`, `DOCS.md`, `ARCHITECTURE.md`.

## Constraints
`.claude/rules/addon-manifest.md`. The Alloy UI is not removed. No new dependency. No push without the user's approval.

## Verification
`test_addon.py`, `npm test`, `npm run build`, `addon-check`; in headless Edge behind `nginx.conf` with stock Alloy: `/`
ends on the pipeline page, **Alloy UI** shows the Alloy graph, its component list and the way back work.

## Definition of Done
- [x] Checks green, results written here.
- [x] `00-index.md` and `HANDOFF.md` updated.

## Results (2026-12-28, Windows)
- `test_addon.py`, `npm test` (217 pass, 2 skipped: no `ALLOY_CONFIG_DIR`), `npm run build`, `go vet`, `go test`,
  `addon-check` pass.
- Headless Edge, `nginx.conf` with stock Alloy: `/` ends on `/pipeline/`; **Alloy UI** shows `/graph`; from there the
  component list opens; the button leads back to `/pipeline/`; no problem in the console.
- Not run: the image, arm64, HA, the Ingress prefix (the redirect and the link are relative).
