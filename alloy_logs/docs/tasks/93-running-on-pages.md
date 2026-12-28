# 93 — The running Alloy on the pages of processors and rules (0.36.2)

**Goal:** `loki.process` and relabel components have what the side panel of the graph shows of the others: health, values
and the **Live debugging** button. Ticket 353.

## Scope
`web/src/detail.ts`, `stages.ts`, `rules.ts`, `styles.scss`, `config.yaml`, `CHANGELOG.md`.

## Constraints
- The same `app-running`, in a compact `bar` form with the values folded. Not on the page of a reusable block.

## Verification
`npm test`, `npm run build`; a browser with the built page; on HA after the update.

## Definition of Done
- [x] Checks green, results written here.
- [x] `00-index.md` and `HANDOFF.md` updated.

## Results (2026-12-28)
- `npm test`: 229 passed, 2 skipped, 0 failed; `npm run build`, `python tests/test_addon.py` passed.
- Headless Edge, the built page on this PC over the HA data (GET only): both pages show the state and the button, the
  button opens `#/live/<id>`.
- `loki.relabel.journal_fields` has `forward_to = []` (only its rules are used), so its live debugging stays empty.
- HA with 0.36.2 (headless Edge through Ingress): both pages show the state and the button, the button opens `#/live/<id>`.
- Not verified: the dark theme, an unhealthy component.
