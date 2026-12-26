# 43 — Angular front end: the stage page

**Goal:** `#/process/<id>` in `web/` shows the stages of a `loki.process` as the list of mockups A2 and A3, and they
can be edited, added, moved, deleted and saved as on the React page.

## Scope
- **List:** top-level stages under the section headers of `model/sections.ts`. A row: group colour, type, summary
  (`new, not saved` for an added stage), dropped-lines counter. A `stage.match` row has an arrow that opens it alone,
  and when closed its result and the number of stages. A switch Collapsed/Expanded opens or closes all; Expanded also
  draws the branch rail on the left. Rows are buttons; the selected one is marked.
- **Panel of a stage** (`ui/src/StagePanel.tsx`, `NewStage.tsx`, `StageForm.tsx`, `DraftForm.tsx`): form or text of a
  saved stage, saved at once; form or text of an added one, which goes into the pending changes; a new stage (type,
  then form, or `empty` text); Move up/down, Add before/after/inside, Delete, with the reason of what cannot be done.
- **Pending changes** (`useChain.ts`): one component at a time, kept over navigation; banner with Review changes,
  Undo, Discard all; one diff and one Save. While pending, saved text, connecting, adding a block and deleting a
  component are off. Leaving the browser page asks.
- **Settings** of the component from the top bar; dropped lines since the start of Alloy under the list.
- The pending-changes service takes any chain, so the rules page can use it.

Out: rules page, the switch, dry runs, dragging in the list. So a stage cannot be moved into or out of a
`stage.match` here (the React page does that by dragging).

## Constraints
- No change to the released add-on or backend; `ui/` changes only in `src/model/`, if at all.
- Bytes, checks, texts, sections and results come from `ui/src/model/`; no branch on a component type name; CSP as in
  `ARCHITECTURE.md`; reuse `app-block-fields`, `app-edit-flow`, `app-review`, `app-side`. No new dependency.

## Verification
- `cd web && npm run build`; `cd ui && npm test && npm run build`.
- `docs/tasks/43-check/` (as `42-check`): headless Edge through nginx with the CSP, the backend and Alloy `validate`:
  sections and results, open one match and all, edit and save a stage as form and as text, add, move, delete, undo,
  discard, review and save pending changes, a 409; light and dark, 390 px; no CSP violation; the backend without `-editable` offers no
  change.

## Definition of Done
The checks pass, index and handoff updated. The user looks at the whole Angular page after React is removed.

## As built (2026-12-26)
- `web/src/editor.ts` (pending changes and the chain of the shown component; takes any `ChainKind`), `stages.ts` (the
  list), `stage-panel.ts` (saved, added and new stage, operations).
- A closed or a dropping `match` shows its result; its row names the selector only. A list or map stage shows its names
  (`site = home`) instead of the Alloy text.
- A stage page stays under unsaved input when the address changes; the React page drops the input there.
- Fixed on the way: the graph now opens the page of a `loki.process` (it opened the panel), and the drop reasons are
  read from `/metrics`.
- Phone width: the component id in the top bar is cut to a few letters beside the Settings button.

## Verification results
Windows: `web` build (1.15 MB, 247 kB transferred); `ui` 119 tests and build. `43-check` in headless Edge through nginx
with the CSP, the backend and Alloy 1.23.0 `validate` (the reload is faked): light and dark, 390 px, the backend without
`-editable`; no CSP violation; console: the missing `favicon.ico` and the expected 409. Run each on a fresh work folder.
`42-check`: with the tile of a `loki.process` kept on its panel (temporary edit), the output equals that of the previous
build except the `#/process/` route; unchanged, it now stops where it expects that panel. Not verified: a screen reader,
a touch device, a real Alloy reload, the Docker build, HA ingress.
