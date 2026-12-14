# 24: Random variants: the panel (after 23)

## Goal
The generator of task 23 is used from a panel of the editor. Release 1.6.0.

## Scope
- Replaces the card above the settings (`web/src/app/variations.ts`): as the sensor is shown, a panel on the right
  from 1200 px, a bottom sheet under the preview below that. The preview stays visible.
- The level selector with one line under it that says what will change; the locks; six animated tiles; "Again",
  "More like this"; "back" through the earlier sets, with the effect the panel was opened with always at hand.
- A tile tapped goes to the preview (and to the garlands in try-on); nothing is saved without "Save".
- On a phone: compact settings above, the tiles scroll.
- English and Russian texts, "?" texts.

- The API is ready: `POST api/wizard/variations` with `{item, device, level: tweak|remix|new, locks: ["colors", "speed",
  layer ids], seed}`; "More like this" sends the chosen variant as `item`.

## Constraints
- Angular Material, no new dependencies. The sensor screen stays as it is (the user, 2026-12-14).

## Verification
- `ng build`, all tests; the local add-on in headless Edge at 1280 and 390 px.
- From task 23: the time of one request on the computer of Home Assistant, after the release.

## Definition of Done
- The user tries it through ingress, on a phone too; CHANGELOG, version, DOCS, index, `HANDOFF.md`.

## Done in 1.6.0 (2026-12-14, closed without the user's look, which moved to task 06)
- `web/src/app/variations.ts`: the panel (service `Variants` and one component for the side of the page and the sheet).
- Decided while doing it: "Again" starts from the same effect as the set shown; with a lock it starts from the effect now
  shown, so that what is kept is what is seen. "More like this" is on once a variant of the set is shown. The arrows
  browse the sets both ways. The sheet has no backdrop (a tap beside it does not throw the sets away); the close button
  and Escape close it. In two columns (900 to 1199 px) the preview gets smaller while the sheet is open. Opening a sensor
  closes the panel. The middle level is named "Anew" ("Заново").
- Run: `ng build`; all `tests/test_*.py` and `edge_cases.py`; the local add-on with two fake garlands in headless Edge at
  1280 (en), 390 (ru) and 1000 px (en): levels, locks, taps, "More like this", sets back, "As it was", no saving request,
  width changes with the panel open, a sensor after it, "?" and Escape, leaving the editor. A first set took 0.8 s.
- Not run: try-on with the panel (no real garland), a real phone, ingress, the time of a request on the computer of
  Home Assistant.
