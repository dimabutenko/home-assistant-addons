# 03: Sparks: moving and reacting

## Goal
"Sparks" that move and react to each other.

## Scope
- Behaviours: runners in lanes, flying and pushing apart, colliding with a ring, chain reaction over neighbours, flock.
- Settings: number of points, speed, size, trail; how readily the chain spreads.
- Reference: `renders/render_sparks.py` (6-9), `renders/render_nature.py` (9, flock).

## Constraints
- Reuse `app/sims.py` / `app/particles.py` where they already do the same thing.
- No point is lost outside the layout; a chain never stays dead.

## Verification
- Tests over a long simulated run for every behaviour. Local UI run.

## Definition of Done
- Selectable in the editor, settings take sensors, texts, README, CHANGELOG, index and `HANDOFF.md` updated.
