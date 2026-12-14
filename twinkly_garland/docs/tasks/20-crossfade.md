# 20: A smooth change of effects (crossfade)

## Goal
One effect flows into the next one, as tracks do with the crossfade of Music Assistant. Release 1.4.0.

## Request (user, 2026-12-14)
Make the change between effects less noticeable; a global setting. Order: after 19, before 06.

## Scope
- One setting for all garlands, "Smooth change of effects, seconds": 0 (off) to 10, default 3 (agreed with the user,
  2026-12-14), on the page Garlands, stored in `settings.json`, with a "?" text and Russian texts.
- Where one live stream replaces another (`live.LiveStream.start`: play, `random`, "Next effect", Home Assistant, MQTT,
  restart after a save), the new one computes both scenes for that time and mixes their frames, then drops the old one.
- No fade from off, to off or in the preview of the browser.

## Constraints
- A change that comes during a fade must not pile up scenes: at most two are computed.
- A failing old scene never stops the new one. The garland stays in real-time mode; restoring at the end is unchanged.
- No new dependencies.

## Verification
- A test with two made-up scenes: the first frame is the old one, the last the new one, the middle a mix; 0 switches at
  once; a second change during a fade; no dip in brightness between two equally bright frames (check how frame bytes map
  to light before choosing the curve).
- All tests, `ng build`; the computing time of a frame during a fade with two heavy effects against the frame interval.

## Definition of Done
- The user sees the change on the garland and sets the time; CHANGELOG, DOCS, index and `HANDOFF.md` updated.

## Done in 1.4.0
- `live.Crossfade`, used by `LiveStream.start`: the old scene keeps moving and is weighted out (smoothstep). Frame bytes
  are linear light (`compose.even`), so the weighted mean has no dip in brightness.
- A change during a change starts from the last mixed frame, standing still: only the new scene is computed.
- A change from a stream that has ended, from off or after Stop does not fade.
- `crossfade` in `settings.json` (0..10, default 3 when absent, no migration), `GET`/`PUT /api/settings`, a slider on
  the page Garlands. No new dependencies.
- Run: all `tests/test_*.py` (new `test_crossfade.py`) and `edge_cases.py`; `ng build`; local add-on in headless Edge
  at 1280 and 390 px with a fake garland (the two buttons, the slider saves); on this PC 73 effects, 600 LEDs: 1.9 ms a
  frame during a change of the two heaviest, without sensor values.
- Not run: ingress, Docker, a garland, the computer of Home Assistant.
