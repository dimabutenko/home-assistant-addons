# 67 — Debugger: view A, the flow

**Goal:** the debugger page switches between **Flow** (A) and **Stepper** (B). In Flow the stages of the component are
cards in a chain, the path of the current line is highlighted up to where it got, and "Came in" and "Went out of this
step" show what the current stage did. The selection, the current step and the opened `match` stages are the same in both
views (`64-debugger-page.md`, "View A, flow"; mockup A).

## Scope

### Page (`web/src/debug.ts`)
- A toggle **Flow | Stepper** in the toolbar. Flow is the default; the choice is kept in `localStorage`.
- The toolbar, the step controls, the keys, the line list on the right and the polling are those of view B. In Flow the
  stage tree and the middle column give way to the canvas (above) and the two panels (below).

### Canvas (`web/src/debug-flow.ts`, `@foblex/flow`)
- Cards in a chain: `Input`, the top-level stages, `Output` with the names of the receivers (`forward_to`).
- Left to right; top to bottom under 700 px. No direction switch.
- A `match` with inner stages is one card with an arrow; open, it is a frame around its own chain, nested ones too. It is
  open by the same rule as in the tree of view B.
- A card: number, type, comment (cut), and what happened to the current line: `line changed`, `2 labels added`,
  `1 value changed`, `passed`, `skipped`, `dropped`, `joined`, `not reached`. With several lines selected, counts:
  `3 passed, 1 changed, 1 dropped`. `Output` says `out` or how many got out.
- The current card is outlined; the lines of the chain are highlighted as far as the current line got; cards it did not
  enter are faded. State is told by text and by the outline, not by colour alone.
- A click or Enter on a card makes it the current step. `Output` is not a step.
- Zoom buttons, **Fit view** and the minimap as on the pipeline page. The view does not fit the whole chain on opening
  (a real pipeline has about 50 top-level stages): it opens at full size and moves to keep the current card visible,
  only when that card is outside the view.
- Cards cannot be dragged; nothing can be connected.

### Panels
- **Came in** and **Went out of this step**, of the current line only: the line with the difference marked, then labels,
  and extracted values, structured metadata and time when there are any. A changed or new value is marked, with `was …`
  or `new`; a removed one says `removed`.
- A dropped line, a skipped stage and a line not yet out of a `match` show the same notes as view B.
- At `Input` there is one panel.

### Model (`web/src/model/debug-flow.ts`, `debug-flow.test.ts`, no Angular)
- The places and sizes of the cards and frames and the links between them, from the rows, the open `match` stages and the
  direction.
- The text of a card from a step, and the counts for several lines.
- How far the path goes (which links are highlighted).

Not here: the breakpoint (task 68); sources and relabel rules as cards, "Paste a line", history search, "Run to next
change" as anything but the existing **Next change**, the animated dots of the mockup.

## Constraints
- CSP and relative URLs as before (own arrow marker, as in `graph.ts`; no inline styles from a library); light and dark by
  the system; usable on a phone: canvas, panels and list stack.
- No new dependency. No change in the backend, Alloy, the patches or `nginx.conf`. No release.
- View B behaves as before. `model/layout.ts` stays as it is.
- Real lines never get into the repository, a test or a log.

## Verification
- In `web/`: `npm test && npm run build`. Pass: the new tests cover nested frames in both directions, the card texts, the
  counts, the path of a skipped `match` and of a dropped line.
- In `backend/`: `go vet ./... && go test ./...`; `python tests/test_addon.py`.
- `docs/tasks/67-check/run.sh` (as `66-check`): Windows, the patched Alloy, made-up lines, behind the CSP of
  `nginx.conf` in headless Edge: record, switch views and keep the place, click a card, step, open a `match`, several
  lines, a chain of 50 stages, light, dark and 390 px; no CSP violation, no console error but the favicon 404. The output
  of `check.mjs` is read: `run.sh` exits 0 even when it fails.
- Not covered: HA, arm64, touch, a real phone.

## Definition of Done
- [x] Code and tests as above, green; the check passes.
- [x] `ARCHITECTURE.md` "Debugger" says how view A lays out and follows the current card.
- [x] `00-index.md` and `HANDOFF.md` updated.
