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
