# 01: Mixing "over" and base brightness

## Goal
A bright top layer replaces the base only where it is lit, and the base can be set to an even mid brightness.

## Scope
- `app/compose.py`: blend `over`: per LED `a = max(src channels) / 255`, `out = out * (1 - a) + src`.
- `app/layered.py`: a per-layer setting "base brightness" (seen 0..100 %, off by default): the max channel of each LED
  becomes `level ** 2.2 * 255`, the hue stays; a black LED takes the layer palette's middle colour.
- Editor (`static/wizard.js`), texts (`help.js`, `ru-help.js`, `ru.js`), README, CHANGELOG, version.

## Constraints
- Saved effects look exactly as before (setting off, no blend changed); golden frames stay identical.

## Verification
- All `tests/test_*.py` and `tests/edge_cases.py`; new cases for `over` and for the level (including black input).
- Local UI run. On the garland the user checks the contrast of base and sparks.

## Definition of Done
- Tests pass, the editor shows both settings, index and `HANDOFF.md` updated.
