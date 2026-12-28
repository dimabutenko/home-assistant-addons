# 80 — Reusable blocks: add a place and edit its values

**Goal:** **Add → Blocks** makes a `stage.use` from a form, and the panel of a place edits its values (mockup 3).

## Scope
A field per parameter with its label: text, number, the existing regex window for a regex, the selector window for a
selector, a switch for a switch parameter. An empty optional value removes the attribute.

## Constraints
The existing add, form and save flow. A form edits the text, it never regenerates it. The general rules of a pipeline are
not changed by the page (`ARCHITECTURE.md`, marker label).

## Verification
`npm test`, `npm run build`, `docs/tasks/80-check/`: add, edit, switch an optional stage off and on, save against a
temporary folder, `alloy validate` passes on the expansion; light, dark, 390 px, no CSP violation.

## Definition of Done
- [x] Code, tests and check green; `DOCS.md` describes `stage.use` and the definition format.
- [x] `00-index.md` and `HANDOFF.md` updated.

## Results (2026-12-28, Windows)
- `npm test` (198 pass, 2 skipped: no `ALLOY_CONFIG_DIR`), `npm run build`, `tests/test_addon.py` pass. `80-check` in
  headless Edge behind the CSP, light and dark: add, edit, optional stage off and on, saves, no violation, no overflow at
  390 px; `alloy validate` (stock Alloy) passes on the expansion of the saved folder. The patched Alloy, the image and HA
  not run.
- A parameter takes the input of the stage attribute it fills as a whole value (selector, regex, number, bool), else text.
- A switch turned off stays in the file as `false`. A place added but not saved shows no slots.
