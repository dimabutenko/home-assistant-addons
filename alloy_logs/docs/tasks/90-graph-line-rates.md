# 90 — Rates on every line of the pipeline graph

**Goal:** every line of our graph shows how much passes over it, as the graph of the Alloy UI does, so that the UI can be
removed (task 91). Decided by the user, 2026-12-28.

## Scope
`web/` (graph and a model of the stream), `DOCS.md`, `ARCHITECTURE.md`.

## Constraints
- The data: `GET /api/v0/web/graph?window=<1..60>`, the stream the Alloy UI reads (handler `graph` in
  `internal/web/api/api.go` of Alloy v1.23.0, client `web/ui/src/hooks/graph.tsx`). Messages end with `|;|` and hold, per
  component and data type, a rate and the target components. Read both before writing, and record a real answer.
- The stream runs only while the graph is open. It does **not** need `live_debugging` (Alloy checks the option only for the
  stream of one component, not for this one; confirmed below), so the graph has no message about it.
- No new dependency.

## Verification
A test of the model on a recorded answer; `npm test`, `npm run build`; in a browser with the patched Alloy and made-up
lines: the numbers on the lines, a fork to two targets, the option off, light and dark.

## Definition of Done
- [x] Checks green, results written here.
- [x] `00-index.md` and `HANDOFF.md` updated.

## Results (2026-12-28)
- A label with the rate on every line over which something passed in the last 5 s (`web/src/graph.ts`, model
  `web/src/model/graph-rates.ts`). No line passed: no label, as in the Alloy UI. Window fixed at 5 s. No new dependency,
  no version change.
- `npm test`: 229 passed, 2 skipped, 0 failed (the model is tested on the recorded answer). `npm run build` and
  `python tests/test_addon.py` passed.
- Windows: `90-check/` (patched Alloy `+alloylogs.3`, repository `nginx.conf`, headless Edge, 4 made-up lines a second):
  the fork shows the rate on both lines, the drop stage halves it, `live_debugging` off (light) and on (dark), both
  directions, a click on a label opens the line, the stream closes on leaving the graph.
- A journal or HTTP push source counts the entries its `relabel_rules` drop (patches 1 and 2 publish them with count 1).
- Not verified: the rate of discovered targets in a browser (model test only), a source of the journal or syslog, a high
  message rate, the Docker image, HA. The user has not seen the page.
