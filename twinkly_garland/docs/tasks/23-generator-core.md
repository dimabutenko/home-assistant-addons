# 23: Random variants: the generator (after 22)

## Goal
The random variants of an effect can be steered and are worth looking at. Released together with task 24 as 1.6.0.

## Request (user, 2026-12-14)
Extend "6 random variations": how bold, locks, going back, "more like this". Order: 21, 22, 23, 24, then 06. A try
with a language model (Gemini through Home Assistant) comes later, as its own task.

## Now
`layered.variations`: six versions of the same layers, every slider at random in 10..80 % of its range (not the sensor
bound ones and not the "extra" ones), one random theme palette when the colours are fixed.

## Scope
- Three levels:
  - `tweak`: sliders near the present values, palettes of close hues;
  - `remix`: sliders widely, the choices of "Sparks", mixing, tree mapping, palettes;
  - `new`: all of that and the patterns and layers themselves, by the rule of `00-index.md` (a calm, dimmer base on
    every LED, a bright lively top in other colours).
- Locks, any combination, none by default: colours, speed, each layer. A locked part is returned unchanged. Sensor
  bindings are kept at every level (a layer with one keeps its pattern).
- Selection: more candidates than shown (about 24 for 6). Only settings that act under the chosen behaviour are
  changed; candidates nearly black, glaring, flashing or nearly still are dropped, and a top layer that cannot be told
  from the base; of the rest the most different ones are returned.
- "More like this": the same request around a chosen variant.

## Constraints
- No new dependencies; the same seed gives the same result.
- Speeds stay calm: no abrupt flashes of the whole garland.

## Verification
- Tests: every level changes only what it lists; every lock; every returned effect passes `layered.clean`; the filter
  drops made-up black, flashing and still clips.
- Time of one request with 600 LEDs on this PC and on the computer of Home Assistant; all tests.

## Definition of Done
- Tests pass, times recorded here; DOCS and index updated. The release is in task 24.

## Done (2026-12-14, not released: the release is task 24)
- `app/variations.py` (the old `layered.variations` removed); the API takes `{item, device, level, locks, seed}`, default
  level `remix`; the present card of the editor sends the new request. Tests: `tests/test_variations.py`.
- Decided while doing it: candidates are played on about 150 LEDs of the garland (8 s, 5 frames a second); "nearly black"
  became "the brightest 2 % of LEDs are below half" (dull variants passed otherwise); a locked layer that shows the
  colours of the effect keeps those colours; when a lock makes every candidate fail, the least bad ones fill the set.
- Time of one request for 6 variants, 600 LEDs, this PC: 0.1 to 0.6 s (two-layer effect and templates, three levels).
  Not measured on the computer of Home Assistant (moved to task 24).
- Run: all `tests/test_*.py` and `edge_cases.py`, `ng build`, the API function called directly; a sheet of pictures of
  the variants looked at. Not run: the page in a browser, the add-on, a garland.
- On the computer of Home Assistant (2026-12-14, 1.6.0, through ingress, one two-layer effect, 600 LEDs, 6 variants,
  two requests a case): 3.4 to 6.8 s (tweak about 6.5, remix about 3.5, new 4 to 7).
