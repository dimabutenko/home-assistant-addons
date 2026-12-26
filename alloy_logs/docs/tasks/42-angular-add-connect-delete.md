# 42 — Angular front end: add, connect, disconnect, delete

**Goal:** in `web/`, a component can be added, connected, disconnected and deleted, as the React page does it.

## Scope
- **+ Add block** on the graph page: the types of `CREATABLE`, then label, form and "Used by the source"
  (`model/create.ts`, `ui/src/AddBlock.tsx`, `CreateForm.tsx`); one diff of all files, one save. After the save the
  panel of the new component opens, or its `#/<page>/<id>` if the type has one.
- **Connect:** drag from a port to a port (only where `Wiring.matches`), and from the keyboard with the keys of
  `@foblex/flow`. The panel shows the diff of `Wiring.connect` or the reason; **Save** or **Cancel**.
- **Disconnect:** click, Enter or tap on a line opens its panel: the hint of the line, **Disconnect**, then the diff
  (`ui/src/ChangePanel.tsx`). This replaces the line tap that shows the tooltip only.
- **Delete:** a button in the component panel (form and text); `Wiring.remove` with its notes. The route of a removed
  component goes back to `#/`.
- All four are off while the page is read-only; unsaved input blocks them as it blocks another tile.
- The graph instructions and `INPUTS.wiring` name what can be done now.

Out (later tasks): stages, rules, the switch.

## Constraints
- As task 41: no change to the released add-on, backend or `ui/`; bytes, checks and texts come from `ui/src/model/`;
  no branch on a component type name; CSP as in `ARCHITECTURE.md`; reuse `app-edit-flow`, `app-review`,
  `app-block-fields`.

## Verification
- `cd web && npm run build`; `cd ui && npm test && npm run build`.
- `docs/tasks/41-check/` copied to `42-check/` and extended (the checks that expect no connecting change): add a rules
  block used by a source, connect by drag and by keyboard, disconnect, delete, a 409 on a two-file change; light and
  dark, 390 px; no CSP violation; `?readonly` offers none of it.

## Definition of Done
The checks pass, index and handoff updated. The user looks at the whole Angular page after React is removed.

## As built (2026-12-26)
- `web/src/add.ts` (types, label, form, "Used by the source"), `change.ts` (connect, disconnect, delete), `side.ts`
  (the frame of these panels). The panel of the page is now one of component, add, connect, line, delete.
- `graph.ts`: a source port names the ports it may be connected to (`fCanBeConnectedTo`), and is off when there are
  none: without a list the library allows every port. Connecting is one-way, from the sender or the offering block.
- **Deviation:** the legend's "Connect" text is the new `INPUTS.ports`, not `INPUTS.wiring`: the latter says "right dot
  to left dot", wrong for top to bottom, and changing it would change the released React page.
- The instructions of the graph are fixed for its life, so they name `C` with "Where the files can be changed".
- Delete is offered in the form and in the text of every component.
- A type with a page opens `#/<page>/<id>`, which is not ported yet. So no panel can be open on such a route, and the
  return to `#/` after a delete there cannot be reached until the stage and rules pages exist.

## Verification results
Windows: `web` build (1.11 MB, 237 kB transferred); `ui` 111 tests and build; `tests/test_addon.py`. `42-check` in
headless Edge through nginx with the CSP, the backend and Alloy 1.23.0 `validate` (the reload is faked), light and dark,
390 px for the new panels, and the backend without `-editable`; no CSP violation. Run each theme on a fresh server: on a
used one the "files changed" banner moves the toolbar under a point that the pan check drags. The console shows the
missing `favicon.ico` and the expected 409 and 422. Not verified: a real touch device (no drag between ports by touch at
all), a screen reader, a real Alloy reload, the Docker build, HA ingress.
