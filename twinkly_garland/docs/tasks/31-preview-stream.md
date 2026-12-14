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

## Done in 1.6.5
- A stream, not batches: `GET api/live/preview/<id>/stream` sends a frame (JSON a line) at the `live_fps` of the garland
  (`/frame` is gone). Nothing is made ahead, so settings, "try by hand" and "test a jump" show in the next frame, and the
  speed of the animation stays true (frames made ahead and thrown away on each change would speed it up).
- `application/octet-stream` without a length: HA ingress passes it on chunk by chunk and does not compress it (read in
  `hassio/ingress.py` and `hassio/http.py` of Home Assistant, not run).
- The page closes the stream when hidden or left and opens it again; 10 s of silence counts as a lost connection.
- uvicorn waits at most 2 s for open answers at a stop (checked on Windows: 2.2 s with an open stream, the shutdown of
  the app still ran; it logs a `CancelledError` then).
- Measured in Edge on the dev PC, a garland at 20 fps: 20.0 fps, median gap 48 ms; the same through a proxy that adds
  0.5 s of round trip: 20.0 fps, gap at most 83 ms. Uneven delays of a real mobile network were not tried.
- Not measured: through ingress (after the push and the update).
