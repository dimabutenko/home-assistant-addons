# 22: Try-on, the editor (after 21)

## Goal
The try-on of task 21 is turned on and off in the editor. Release 1.5.0.

## Scope
- A button "Try on" in the editor: a list of garlands with checkboxes and "All"; a garland being scanned is disabled.
- While it is on: clearly shown, with a button to turn it off; the choice of garlands can be changed.
- Edits, the sensor value set by hand and the test jump go to the garlands as they go to the preview.
- Turned off when the editor is left in any way: another page, "back", a closed tab (`pagehide`, a request that
  survives it). A heartbeat every few seconds; the screen is kept awake where the browser allows it (agreed with the
  user, 2026-12-14).
- If the add-on ended it (lease, restart), the page shows it as off.
- English and Russian texts, a "?" text.

## Constraints
- The preview keeps working as now, with or without try-on.
- Angular Material, no new dependencies.

## Verification
- `ng build`, all tests; the local add-on with fake garlands in headless Edge at 1280 and 390 px.

## Definition of Done
- The user tries it on the garlands through ingress, on a phone too; CHANGELOG, version, DOCS, index, `HANDOFF.md`.
