# 17: The centre of every layer

## Goal
The user can move the centre of any effect across and up / down, to correct how it looks and to combine layers.

## Scope
- "Centre, across" and "Centre height" (0..1, 0.5) per layer. Patterns are computed around the new centre; the picture of
  particle layers is moved with wrap-around. Not on Readings, Twinkle, Noise, Slow stars, Glitter.
- Default 0.5 for ripple, pinwheel, radar (was 0.4); saved 0.4 is migrated once, with a backup.

## Constraints
- At 0.5 the frames are as before. Variations leave the new sliders alone.

## Verification
- All `tests/`; every layer with the sliders changes when moved; the user's look on the garland.

## Definition of Done
- Released, and the user has tried it.
