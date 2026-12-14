# 19: A page of templates, marked and locked effects of the add-on

## Goal
Templates have their own page, every effect shows whose it is, and an update or a slip of the finger cannot spoil an
effect of the add-on. Release 1.3.0.

## Request (user, 2026-12-14, after trying 1.2.0)
1. A separate page "Templates" in the menu; the Library no longer has the group of templates.
2. An icon on every effect of the Library: a puzzle piece for the add-on's, a person for the user's. The two groups stay.
3. Effects of the add-on cannot be changed: "edit" opens a copy, which is saved as the user's. What is already changed
   stays as it is now.
4. Effects of the add-on can still be deleted (to take them out of `live:random`). A deleted one does not come back.
5. "Falling balls" and "Billiard balls" are the add-on's.

## Scope
- Route and drawer item "Templates"; the cards as in today's group, a template only makes a new effect.
- "Create effect" keeps "from scratch" and leads to the page of templates instead of listing them (to show the user).
- The server refuses to save over an effect of the add-on, a rename included; look for every path that writes an effect.
  Changes the add-on makes itself (migrations, a renamed palette) still apply.
- A copy gets a free name ("<name> copy", as today).
- Migration: the two effects of the old particle page (0.23.0) get `origin: addon`, once, with a copy
  `wizard.json.before-1.3`. Also check the history for other names the add-on gave in older versions.
- Russian texts for every new label.

## Constraints
- Nothing is deleted and no effect changes its frames or its name.
- No new dependencies.

## Verification
- All `tests/test_*.py` and `edge_cases.py`; tests of the refused save and of the migration (run twice).
- `ng build`; local add-on in a browser at a wide and a 390 px width: both pages, the icons, "edit" of an add-on effect.

## Definition of Done
- The user sees the page and the icons, and "edit" of an add-on effect makes a copy; CHANGELOG, DOCS, index and
  `HANDOFF.md` updated.

## Seen on the real add-on (2026-12-14, read-only, names only)
1.2.0: 84 effects (67 add-on, 17 user), 38 templates. All 35 ready effects are there. Six plain ones are not (Twinkle,
Candy stripes, Slow stars, Glitter, Rain, Double helix): deleted or renamed, unknown which. Contents were not compared.
