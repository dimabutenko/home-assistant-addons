# 04: Sparks: natural phenomena

## Goal
The scenes after nature as behaviours of "Sparks".

## Scope
- Wind in leaves (gusts crossing the crown), coals in the wind (heating and cooling, colour follows the heat), drops on
  still water (damped rings adding up), sunflower (opening along the golden angle).
- Settings: how often (gusts, breaths, drops), strength, speed, fading; a jump of a sensor can cause a gust or a drop.
- Reference: `renders/render_nature.py` (5-8).

## Constraints
- Where "Ripples" or "Flame" already do something alike, extend them instead of copying.
- Gust and drop times come from the scene seed, not from a fixed list as in the preview.

## Verification
- Tests over a long simulated run; same seed gives the same frames. Local UI run.

## Definition of Done
- Selectable in the editor, settings take sensors, texts, README, CHANGELOG, index and `HANDOFF.md` updated.
