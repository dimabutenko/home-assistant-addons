# 84 — Release 0.34.0: reusable blocks

**Goal:** the add-on on HA has the blocks of tasks 77-83.

## Scope
`config.yaml` 0.34.0, `CHANGELOG.md`, `DOCS.md`, `README.md` (also: going back to 0.33.0 needs detached places). Alloy and
its patch level do not change.

## Constraints
`.claude/rules/addon-manifest.md`. No push without the user's approval. Making blocks of the user's pipeline and changing its
general rules is done by the user on the page, not by this task.

## Verification
`addon-check`, `test_addon.py`, `go vet`, `go test`, `npm test`, `npm run build`, the checks of 79-83. After the update,
read-only on HA: started, components healthy, no errors in the log, the page answers with the CSP, `/api/pipeline` lists
the blocks the user made. Not run on the PC: the image build, arm64.

## Definition of Done
- [ ] Checks green, results written here.
- [ ] `00-index.md` and `HANDOFF.md` updated.
