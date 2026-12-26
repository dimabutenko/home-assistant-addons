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
