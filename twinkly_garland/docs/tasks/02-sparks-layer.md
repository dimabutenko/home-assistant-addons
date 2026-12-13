# 02: Layer "Sparks": standing sparks

## Goal
One layer kind for lights that stay in place, put together from independent settings.

## Scope
- New layer type "Sparks", used with mixing `over`:
  - where born: evenly random, never side by side (blue noise), in flocks (noise field), around a moving height (bell);
  - how many: a steady share, or a slow wave (growing and ebbing, its length is a setting);
  - strength: equal, spread, rare bright ones (power law);
  - life: time to swell and time to die away, each LED with its own spread; twinkle while lit;
  - special orders: filling up and leaving one by one; stars by magnitude (bright first); rain (a drop spreads to
    its neighbours);
  - rhythm, needed by the effects of task 06: a new random set several times a second, own clocks (random,
    golden-ratio or slowly synchronising phases), a share that follows the pattern of the layer below;
  - colours.
- Settings that do nothing for the chosen variant are hidden.
- Reference: `renders/render_sparks.py` (1-5), `renders/render_nature.py` (1-4).

## Constraints
- "Glitter", "Twinkle", "Slow stars" stay as they are.
- A frame of a 600-LED garland stays within a few ms on a PC (precompute neighbours, no all-pairs search per frame).

## Verification
- Tests: every variant renders, same seed gives the same frames, the share of lit LEDs follows the setting, no jump of
  a LED from dark to full in one frame with a long swell. Local UI run.

## Definition of Done
- Every variant is selectable and its sliders take sensors; texts, README, CHANGELOG, index and `HANDOFF.md` updated.
