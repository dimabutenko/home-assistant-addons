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

## Done in 1.6.3 (2026-12-14)
- `app/ahead.py`: one thread; a pass makes the missing clips of every garland (the user's effects, those of the add-on,
  the templates; at most 500), on the disk only. Passes: start, save or delete of an effect, palettes, garland settings,
  apply or restore of a layout; again in 5 min if a garland or Home Assistant did not answer.
- Pauses: after every frame of a clip, as long as the frame took; 4 times that while any live scene streams.
- Measured on the dev PC (Windows), 600 LEDs, a live stream with a fake garland, 73 clips computed ahead:

  | | stream alone | ahead without pauses | ahead with pauses |
  |---|---|---|---|
  | time for 73 clips | | 1.8 s | 9.6 s |
  | `compute_ms`, 12 / 25 fps | 0.7 / 0.7 | 1.4 / 1.3 | 1.3 / 1.1 |
  | gap between frames p99, ms, 12 fps | 96 | 96 | 97 |
  | gap between frames p99, ms, 25 fps | 48 | 49 | 51 |

  The frame rate stayed at 12.0 and 25.0. `compute_ms` about doubles (under 2 ms of the 40 ms of a frame at 25 fps).
- A picture of an effect with sensors shows their values of the time it was computed: right after a restart of the host
  some may still be unavailable.
- Run: all tests; the start-up of the app in a temp folder (73 computed, a saved effect 1 more).
- Not run: the add-on on Home Assistant, the measurement on its computer, a real garland.

## On Home Assistant (2026-12-14, 1.6.4, through ingress)
- Both garlands playing: 18 frames a second of 18, `compute_ms` 3.2 and 3.7 about 4 minutes after the start. Whether
  thumbnails were being computed at that moment is not known (the add-on log was not read).
- A first request for all 122 thumbnails from the script: 1.1 to 1.2 s a garland, so they had been computed.
