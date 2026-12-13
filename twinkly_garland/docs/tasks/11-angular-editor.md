# 11: Angular Material: the whole editor

## Goal
The four steps of the editor (Colours, Pattern, Tune, Sensors) work in the new front end.

## Scope
- All of `wizard.js`, including what tasks 02-07 added to it. Split into 11a / 11b if it does not fit one session.

## Constraints
- As in task 09. Behaviour and saved data do not change.

## The user's rules for the new page (from task 10)
- One shell (drawer and header) on every page, pages come from the router; lines, not colours, part the drawer and header.
- Material components and Material's ideas as far as they go. Floating buttons are icons with tooltips; the main one is a
  FAB, the actions unfolding above it are small ones with their own colours. No menu in the desktop header.
- "Save" shows only while the effect differs from the saved one (done in 0.61.x, with variations and "Delete").

## Verification
- Local run of every control, both languages, both themes, phone width; build; tests.

## Definition of Done
- An effect can be made, saved and played with the new editor only; index and `HANDOFF.md` updated.

## Done in 0.62.0 (2026-12-13), accepted by the user (0.62.1)
No split into 11a / 11b. The steps of the old wizard became parts of the accepted layout; choices made while building,
to be confirmed by the user:
- Pattern: a card at the top of a layer tab; "Change pattern" unfolds the pictures in it; "+" beside the tabs adds a
  layer; a new effect from scratch opens with the pictures unfolded, as before.
- Colours, "When a sensor jumps", "Sensors only for a jump", "What follows sensors": the tab "Whole effect".
- The colour mode and the palettes are selects (a palette with its gradient), not a grid of swatches.
