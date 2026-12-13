# 08: Harmonious UI: grouping and "?" buttons

**Replaced by tasks 09-14 (user, 2026-12-13):** the panels restyled by hand were not accepted; the front end moves to
Angular Material. The grouping below goes into task 09.

## Goal
The whole page looks calm and consistent, and controls are grouped by meaning.

## Scope
What the user showed (dark theme, Russian):
- The "?" circles are too big and compete with the controls.
- Panel under the preview: tree mapping, shape, name + Save, Save and play, Stop, All effects, 6 variations and Delete
  lie in one pile. Separate: how it lies on the garland / saving / playing / leaving and other actions; Delete apart.
- Sensor panel: scale, "follow the last 30 minutes", reaction, jump sensitivity, action on a jump, manual test, other
  sensor and Remove run together. Make blocks with headings: sensor, scale, reaction, on a jump, test.
- The scale fields are hard to read: "lowest of the last 30 minutes → -0.08 / maximum → -0.5" does not say that the
  numbers are the slider values at the lowest and the highest reading.

Then go through every screen (Library, the four editor steps, Garlands, Palettes, Scan, dialogs) for the same faults:
one size and rhythm of buttons, labels, gaps and headings, in `app/static/style.css`.

## Constraints
- Behaviour does not change; no new dependencies. Light and dark theme, phone width, both languages.
- A small "?" keeps a touch area comfortable on a phone.
- Show the user screenshots before and after of the two panels first and get an ok, then do the other screens.

## Verification
- `tests/test_ui_texts.py`; local UI run with screenshots of every screen (desktop and phone width, both themes).

## Definition of Done
- The user accepts the screenshots; CHANGELOG, version, index and `HANDOFF.md` updated.
