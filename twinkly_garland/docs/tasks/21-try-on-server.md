# 21: Try-on, the server part

## Goal
The effect in the editor plays on chosen garlands, live, and nothing from outside switches them meanwhile.
Released together with task 22 as 1.5.0.

## Request (user, 2026-12-14)
While editing an effect, turn on a mode for one, several or all garlands: they show the effect as edited and ignore
automations and every other switching. Leaving the editor in any way turns it off and the normal flow goes on.
Order: 21, 22, then 06.

## Scope
- API `api/tryon/...`: start (devices, the effect as in the editor), update the effect, sensor value by hand and test
  jump, heartbeat, stop. Each garland gets its own `LayeredScene` on its own layout; updates go through `apply`.
- A garland held by try-on: Home Assistant commands (MQTT, brightness included), `api/play`, `api/live/play`, `next`,
  `stop` and `random` rounds do not touch it; a scan cannot start on it. Callers get a success answer, never an error,
  so that the fallback of an automation does not fire. Other garlands work as usual.
- Another client changes the mode of a held garland: the add-on sets real-time mode again (today the stream ends).
- Lease: without a heartbeat for 120 s the add-on ends the try-on itself.
- At the end, per garland: the last command that came from outside during the try-on is carried out; without one the
  garland returns to what it did before (the same live effect, or its previous mode). Agreed with the user, 2026-12-14.
- Status and MQTT state: the garland is on and marked as being in try-on.

## Constraints
- The hold lives in memory only: a restart of the add-on ends it.
- A second start takes the garlands over (one try-on at a time).
- A garland that does not answer is reported and left out; the others start.
- No new dependencies.

## Verification
- `tests/test_tryon.py` with fake garlands: each ignored command, the deferred command, restore without one, the lease,
  the mode changed from outside, a scan refused, a second start.
- All `tests/test_*.py` and `tests/edge_cases.py`.

## Definition of Done
- Tests pass; DOCS and index updated. The release itself is in task 22.
