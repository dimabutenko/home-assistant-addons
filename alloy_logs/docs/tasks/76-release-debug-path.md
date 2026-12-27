# 76 — Release 0.33.0: the path of a line

**Goal:** the add-on on HA runs the debugger with the path (`70-debug-path.md`).

## Scope
`Dockerfile` (patch level 3 and its sha256), `config.yaml` 0.33.0, `CHANGELOG.md`, `DOCS.md`.

## Constraints
`.claude/rules/addon-manifest.md`. No push without the user's approval.

## Verification
`addon-check`, `test_addon.py`, `go vet`, `go test`, `npm test`, `npm run build`, the checks of 74 and 75; the downloaded
release asset matches the digest of GitHub. Not run on the PC: the image build, arm64.
After the update, read-only on HA except Record and Stop which the user presses: `alloylogs.3`, components healthy, a
recording of `loki.process.journal`: share of lines with `source not seen`, `not arrived` and `differs`, lines dropped by
rules against Alloy's counters, CPU and memory of the add-on before, during and after; no recorded line in its log.

## Results (2026-12-27)
- Patch level 3; the downloaded asset has the digest of GitHub (`2fff6303...d4621`) and reports `alloylogs.3`.
- Passed on Windows: `test_addon.py`, `go vet`, `go test`, `npm test` (187 pass, 2 skipped), `npm run build`, `74-check`
  and `75-check` (patched Alloy of task 71).
- Not run: the image build, arm64, HA.

## Definition of Done
- [ ] Checks pass, version commit made, the push asked for.
- [ ] 0.33.0 runs on HA, the HA checks written here.
- [ ] `00-index.md`, spec 70 and `HANDOFF.md` updated.
