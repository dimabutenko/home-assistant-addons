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
