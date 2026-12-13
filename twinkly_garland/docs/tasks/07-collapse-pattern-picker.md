# 07: Pattern step: fold the list once a pattern is chosen

## Goal
The "Pattern" step of the editor stays short: after a choice the big list of patterns is folded away.

## Scope
- `wzPattern` in `app/static/wizard.js`, per layer card:
  - no choice made yet: the list is open;
  - after the user picks a pattern: the list folds; the card shows the chosen one (live thumbnail and name) and a
    button to open the list again and pick another.
- "No choice made yet" = the layer of a new effect or one added with "+ Layer" (they come with a default pattern that
  the user has not picked). Picking that default one counts as a choice. A saved effect opens folded.
- Texts (`ru.js`), styles, CHANGELOG, version.

## Constraints
- Only the editor's view changes: nothing new is saved with the effect.
- Folded state is per layer and survives moving a layer up or down.
- Thumbnails of a folded list are not requested or animated.

## Verification
- `tests/test_ui_texts.py`; local UI run: new effect, added layer, saved effect, reorder, both languages, narrow screen.

## Definition of Done
- Behaves as above, index and `HANDOFF.md` updated.
