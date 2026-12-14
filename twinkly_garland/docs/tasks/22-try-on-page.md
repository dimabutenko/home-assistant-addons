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

## Done in 1.5.0
Closed on 2026-12-14 without the user's look (their choice): it is checked together with task 06.

- `web/src/app/tryon.ts` (state, heartbeat, wake lock), `tryon-dialog.ts`, the button and the bar in the editor.
- Decided while doing it: the dialog starts with the garland of the preview; the buttons "Save and play" and "Stop" of
  the editor are removed (user, 2026-12-14: not needed with try-on); the page Garlands shows "Try-on" without buttons for a held garland.
- Run: `ng build`; all `tests/test_*.py` and `edge_cases.py` (before the last text changes, after them `test_web_texts.py`
  and `test_ui_texts.py`); the local add-on with two fake garlands in headless Edge, 1280 (en) and 390 px (ru): start,
  edit, by hand, jump, heartbeat, ended by the add-on, turn off, back, menu, page left, tab closed, a scanned garland.
- Not run: ingress, a real phone, a real garland, Docker, the wake lock. The heading of the dialog was shortened after the
  browser run and not looked at again.
- After the browser run the two buttons of the editor were removed: only `ng build` and the text tests were run for it.
