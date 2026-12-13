# 12: Angular Material: Garlands and Palettes

## Goal
The Garlands and Palettes screens work in the new front end.

## Scope
- Garland cards with the live picture and settings; the palette list and editor.

## Constraints
- As in task 09.

## Verification
- Local run, both languages, both themes, phone width; build; tests.

## Definition of Done
- Both screens do what the old ones do; index and `HANDOFF.md` updated.

## Done in 0.64.0 (2026-12-13), accepted at 0.64.1
- The user (2026-12-13): the two buttons of a playing garland are icons in one row; built-in palettes stay read-only.
- `garlands.*`: a card per garland; frames a second and back dimming are sliders, shape a select, saved on change.
- `palettes.*`: list and editor side by side from 840 px; below that the editor is `#/palettes/edit`. Additions to the old
  page: "Save" only while the palette differs, a question before unsaved changes are dropped.
- Shared: `wide` and the kept scroll of the lists in `nav.ts`, `openEffect` and `clearClips` in `library.ts`,
  `store.renamePalette` (the effect in the editor follows a rename).
