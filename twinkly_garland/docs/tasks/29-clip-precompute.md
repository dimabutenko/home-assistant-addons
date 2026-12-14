# 29: Thumbnails computed ahead

## Goal
The first opening is quick too. Item 6 of the scan.

## Scope
- After the start and after a change of an effect, palette or layout: missing clips are computed in the background,
  one at a time with pauses.

## Constraints
- The live streams on the garlands must not suffer: first measure `compute_ms` and frame timing while clips are
  computed; pause or slow down if they do.

## Verification
The measurement recorded here; tests.

## Definition of Done
Tests pass, no visible harm to the streams; CHANGELOG.
