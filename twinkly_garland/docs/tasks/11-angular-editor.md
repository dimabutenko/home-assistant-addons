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
