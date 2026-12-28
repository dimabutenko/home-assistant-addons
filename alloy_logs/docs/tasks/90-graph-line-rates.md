# 90 — Rates on every line of the pipeline graph

**Goal:** every line of our graph shows how much passes over it, as the graph of the Alloy UI does, so that the UI can be
removed (task 91). Decided by the user, 2026-12-28.

## Scope
`web/` (graph and a model of the stream), `DOCS.md`, `ARCHITECTURE.md`.

## Constraints
- The data: `GET /api/v0/web/graph?window=<1..60>`, the stream the Alloy UI reads (handler `graph` in
  `internal/web/api/api.go` of Alloy v1.23.0, client `web/ui/src/hooks/graph.tsx`). Messages end with `|;|` and hold, per
  component and data type, a rate and the target components. Read both before writing, and record a real answer.
- The stream runs only while the graph is open. It needs `live_debugging`: without it the graph says so and keeps the rates
  of the cards, which come from `/metrics`.
- No new dependency.

## Verification
A test of the model on a recorded answer; `npm test`, `npm run build`; in a browser with the patched Alloy and made-up
lines: the numbers on the lines, a fork to two targets, the option off, light and dark.

## Definition of Done
- [ ] Checks green, results written here.
- [ ] `00-index.md` and `HANDOFF.md` updated.
