# 18: Remove the "Readings" pattern

## Goal
The pattern "Readings" is gone from the add-on and from both pages (user, 2026-12-13: not needed).

## Scope
- First, read only: which saved effects on the real add-on use a `readings` layer (names, and whether a layer is the
  only one). Tell the user before anything is built if there is such an effect.
- Back end: `app/readings.py`, the `readings` kind in `app/layered.py`, its tests in `tests/test_layered.py`.
- Migration at start, like `layered.drop_removed()` (0.42.0): the layers go, an effect with no other layer goes too, a
  copy of `wizard.json` is kept (a new name, not the 0.42 one). Safe to repeat. The sensors and pushes of the removed
  layers go with them.
- Old page: `app/static/wizard.js`, `help.js`, `ru-help.js`, `ru.js`.
- New page: `api.ts`, `store.ts`, `tune.ts`, `tune.html`, `setting.ts` in `web/src/app/`.
- `DOCS.md`, `CHANGELOG.md`, version (the second number: a feature changes).

## Constraints
- Every other effect stays as it is; golden frames stay byte-identical.

## Verification
- All `tests/test_*.py` and `edge_cases.py`, with a test of the migration; `ng build`; both pages in a local run.

## Definition of Done
- No "Readings" in code, texts or saved effects; index and `HANDOFF.md` updated.

## Done in 0.63.0
- Real add-on (0.62.1) before the change: one effect used the layer, "Zigbee mesh" (its only layer); the user agreed to
  delete it.
- `layered.drop_removed()` now handles both removed kinds and drops their sensors and pushes; the copy of the file is
  `wizard.json.before-0.63`.
