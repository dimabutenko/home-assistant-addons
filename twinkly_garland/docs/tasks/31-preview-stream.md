# 31: A smooth preview in the editor

## Goal
The preview runs at the frame rate of the garland, also away from home. Item 8 of the scan.

## Scope
- Frames in batches (or a stream that works through HA ingress) instead of one request per frame.
- Settings, "try by hand" and "test a jump" still act at once.

## Constraints
- No new dependencies.

## Verification
Frame rate measured in a browser and through ingress; tests.

## Definition of Done
Tests pass; CHANGELOG.
