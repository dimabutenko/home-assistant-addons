# 44 — Angular front end: the rules page

**Goal:** `#/rules/<id>` in `web/` shows the rules of a relabel component in the order of execution, and they can be
edited, added, copied, moved (also by dragging), deleted and saved as on the React page.

## Scope
- **List:** one row per rule: number, action, summary (`new, not saved` for an added rule), first comment line. Rows are
  buttons; the selected one is marked. A rule is dragged within the list (`@angular/cdk/drag-drop`). `No rules.` when
  empty, **Add rule** below.
- **Panel of a rule** (`ui/src/RulePanel.tsx`): the form of a saved rule, saved at once; of an added one or a new one,
  into the pending changes. Move up/down, Add before/after, Copy, Delete, with the reason of what cannot be done. Copy
  shows the copy.
- **Operations** of the stage panel become one component for both chains; Copy where the chain kind copies.
- **Settings** of the component from the top bar, as on the stage page (the React page has a tile).
- Pending changes, banner, review and save are those of the stage page. A tile of the graph and a new relabel component
  open the page.

Out: dry run of rules and captured lines (not ported, `ARCHITECTURE.md`), the switch.

## Constraints
- No change to the released add-on or backend; `ui/` changes only in `src/model/`, if at all.
- Bytes, checks and texts come from `ui/src/model/`; no branch on a component type name; CSP as in `ARCHITECTURE.md`.
  No new dependency.

## Verification
- `cd web && npm run build`; `cd ui && npm test && npm run build`.
- `docs/tasks/44-check/` (as `43-check`): headless Edge through nginx with the CSP, the backend and Alloy `validate`:
  rows, edit and save a rule, add, move, drag, copy, delete, undo, discard, review and save pending changes, a 409;
  light and dark, 390 px, the backend without `-editable`; no CSP violation. `43-check` gives the same result as before.

## Definition of Done
The checks pass, index and handoff updated. The user looks at the whole Angular page after React is removed.

## As built (2026-12-26)
- `web/src/rules.ts` (the list), `rule-panel.ts` (saved, added and new rule), `operations.ts` (both chains).
- On a touch screen a rule is held for 300 ms before it is dragged, so a swipe scrolls the list.

## Verification results
Windows: `web` build (1.22 MB, 260 kB transferred); `ui` 119 tests and build. `44-check` (run with
`../43-check/serve.sh config <work>`) in headless Edge: light, dark, 390 px, the backend without `-editable`; no CSP
violation; console: the missing `favicon.ico` and the expected 409. The hold delay was added after the dark and read-only
runs; the light run was repeated with it. `43-check` (light) as before. Not verified: dragging by touch, a screen reader,
a real Alloy reload, the Docker build, HA ingress.
