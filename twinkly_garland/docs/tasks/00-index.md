# twinkly_garland tasks: two-layer "sparks" effects

| # | Task | Release check by the user | Status |
|---|------|---------------------------|--------|
| 01 | [Mixing "over" and base brightness](01-over-blend-base-level.md) | contrast of base and top on the tree | DONE |
| 02 | [Layer "Sparks": standing sparks](02-sparks-layer.md) | the first behaviours live | DONE |
| 03 | [Sparks: moving and reacting](03-sparks-motion.md) | motion on the tree | DONE |
| 04 | [Sparks: natural phenomena](04-sparks-nature.md) | natural scenes on the tree | DONE |
| 05 | [Tree mapping per layer](05-mapping-per-layer.md) | mixes of mappings | DONE |
| 07 | [Pattern step: fold the list after a choice](07-collapse-pattern-picker.md) | the editor on the phone | DONE |
| 08 | [Harmonious UI: grouping and "?" buttons](08-ui-harmony.md) | the look of every screen | BLOCKED (replaced by 09-14) |
| 09 | [Angular Material: prototype of the editor](09-angular-prototype.md) | the look, before the rest | DONE |
| 10 | [Angular: page shell and Library](10-angular-library.md) | the Library | DONE |
| 11 | [Angular: the whole editor](11-angular-editor.md) | making an effect | DONE |
| 18 | [Remove the "Readings" pattern](18-remove-readings.md) (before 12) | the Library and the list of patterns | DONE |
| 12 | [Angular: Garlands and Palettes](12-angular-garlands-palettes.md) | both screens | DONE |
| 13 | [Angular: Scan](13-angular-scan.md) | a real scan | DONE |
| 14 | [Angular: switch over](14-angular-switch.md) | every screen through ingress | DONE |
| 15 | [Page "Sensors": which entities the add-on uses](15-sensor-selection.md) (after 10) | the picking, on a phone too | DONE |
| 16 | [Templates apart from effects](16-templates.md) (after 10) | the three groups, an effect from a template | DONE |
| 19 | [A page of templates, marked and locked effects of the add-on](19-templates-page-locked-effects.md) | the page, the icons, "edit" makes a copy | DONE |
| 17 | [The centre of every layer](17-layer-centre.md) | every layer moved; the user's look on the garland | BLOCKED (merged into 06) |
| 20 | [A smooth change of effects](20-crossfade.md) (after 19) | the change on the garland, the setting | DONE |
| 21 | [Try-on: the server](21-try-on-server.md) (after 20) | with task 22 | DONE |
| 22 | [Try-on: the editor](22-try-on-page.md) (after 21) | the effect of the editor on the garlands (not yet looked at: with 06) | DONE |
| 23 | [Random variants: the generator](23-generator-core.md) (after 22) | with task 24 | DONE |
| 24 | [Random variants: the panel](24-generator-panel.md) (after 23) | the panel, the levels and locks (not yet looked at: with 06) | DONE |
| 25 | [A trial of effects by Gemini](25-gemini-trial.md) (after 24) | the previews: are they good enough | DONE (rejected by the user: no Gemini feature) |
| 06 | [Ready two-layer effects and the centre of every layer](06-ready-effects.md) (after 25) | the effects and a moved centre on the garland | IN_PROGRESS |
| 26 | [Thumbnails: the server keeps them](26-clip-cache-server.md) | with 27 | DONE |
| 27 | [Thumbnails: the page keeps them](27-clip-cache-page.md) | the Library opened again | DONE |
| 28 | [Lighter thumbnails](28-light-clips.md) | the look of the cards | DONE |
| 29 | [Thumbnails computed ahead](29-clip-precompute.md) | the first opening | DONE |
| 30 | [Faster random variants](30-faster-variations.md) | the panel of variants | DONE |
| 31 | [A smooth preview in the editor](31-preview-stream.md) | the preview away from home | DONE |
| 32 | [The first load of the page](32-first-load.md) | nothing to see | DONE |
| 33 | [Log of a slow start](33-slow-start-log.md) | nothing to see | IN_PROGRESS |
| 34 | [Time limits of the calls to a garland](34-device-timeouts.md) | the effect changes in time | IN_PROGRESS |

One task per session, in this order (19 to 25, then 06 with 17 in it, the user's choice of 2026-12-14); each ends with a release (version, CHANGELOG) after the user's ok to push.

26 to 32 are the fixes of the performance scan (the user took all of it, 2026-12-14), in this order, before 06.

## What was agreed (2026-12-13)
- **Base** = every LED lit, calm, slow, even, dimmer than the top (about 25..40 % of the *seen* brightness, linear =
  seen ^ 2.2); it does not have to be one colour. **Top** = a part of the LEDs,
  bright, alive, in other colours. Both are ordinary layers (up to 4 per effect).
- The top layer is one constructor "Sparks": behaviour and settings, every setting can follow a sensor.
- Natural look: a light swells and dies away smoothly, the density follows a slow wave; no abrupt whole-tree flashes,
  no tight clumps spreading to neighbours.

## Liked, to be built
Preview scripts are in `renders/` (untracked GIFs, never commit them).

| Script | What | Task |
|---|---|---|
| `render.py` | the first 12 effects, kept as they are | 06 |
| `render_layers.py` | 12 two-layer effects (calmer bases in `render_final.py`) | 06 |
| `render_sparks.py` 1-5 | even, never side by side, flocks, rare bright, bell | 02 |
| `render_sparks.py` 6-9 | runners in lanes, pushing apart, colliding, chain reaction | 03 |
| `render_nature.py` 1-4 | one by one (growing), filling, stars at dusk, rain | 02 |
| `render_nature.py` 5-9 | wind in leaves, coals, drops on water, sunflower, flock | 04 (flock: 03) |

The catalogue shown to the user: `render_final.py` (`renders/final/`).

**Dropped:** `render_chains.py` (clumped) and the finales of `render_spread.py` (abrupt). Do not build them.

The previews are sketches on screen only: nothing was seen on a garland, and their stateful parts assume a 0.07 s
frame step. In the add-on speeds go by real time (`dt`), randomness comes from the scene seed, and every new setting has
a "?" text (`help.js`, `ru-help.js`) and a Russian label.
