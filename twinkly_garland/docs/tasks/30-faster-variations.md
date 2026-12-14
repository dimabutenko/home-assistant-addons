# 30: Faster random variants

## Goal
A set of variants appears much sooner than the present 3.3 s + 0.8 s. Item 7 of the scan.

## Scope
- Profile `variations.variations` with 600 LEDs; judge candidates on fewer LEDs and frames; show tiles as they come
  if that is still needed.

## Constraints
- The same seed gives the same result between runs (it may differ from 1.6.0).

## Verification
Times before and after; tests.

## Definition of Done
Tests pass; CHANGELOG.

## Done in 1.6.4 (2026-12-14; measured on the dev PC only)
- Profile: the time is in playing frames of the candidates (24 or more for 6 tiles, plus the base alone of each). The
  number of simulated LEDs hardly matters: 100 instead of 150 saved about 6 %.
- A candidate is played 4 s instead of 8 s (of 792 candidates the verdict changed for about 4 %), 3 are made per tile
  instead of 4 (up to 3 rounds instead of 2), and the base alone is played only if nothing else is wrong. 2 per tile was
  faster still, but the set was visibly less varied (mean distance to the nearest tile 1.06 against 1.25), so not taken.
- Time of one request for 6, 600 LEDs, the 33 two-layer ready effects, this PC, mean over a level:
  0.61-0.67 s before, 0.27-0.29 s after; worst 1.64 s before, 0.55 s after.
- Tiles as they come: not done, not needed by these numbers; to be decided after the time on Home Assistant.
- The same seed gives the same result (checked); it differs from 1.6.3.
- Run: all `tests/test_*.py` and `edge_cases.py`. Not run: the page in a browser, the add-on, a garland.

## On Home Assistant (2026-12-14, 1.6.4, through ingress)
- One two-layer effect ("Runners"), both garlands (600 LEDs on one), 6 variants, two requests a case: tweak 1.0 to 1.1 s,
  remix 1.2 to 1.5 s, new 1.4 to 1.7 s (1.6.0: 3.4 to 6.8 s). Tiles as they come: not done for the variants.
- The pictures of 6 new variants then take 2.1 to 2.3 s: the larger part of the wait for the panel is now there.
