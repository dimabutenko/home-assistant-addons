# Handoff 2026-12-13: release 4 (0.38.0, readings) committed and pushed, not installed yet

This repository is public: no IP addresses, tokens or personal data in this file.

## Status
- Release 4 (0.38.0), readings: **written, tested locally, committed and pushed (user's ok 2026-12-13), not installed**. New sliders of
  the Readings layer, all 0 by default: colour by value, weak ones flicker, falling caps, rings over the tops, small sharp
  stars. All `tests/test_*.py` and `edge_cases.py` passed; frames of the 54 saved effects and the 4 readings looks are
  byte-identical to 0.37.0. Not run: a garland, the web UI.
- Six effects are defined but **not saved**: Home spectrum, Signal towers, Signal stars, Zigbee mesh, Pulse rings,
  Network comets (last two need no new code). Definitions: `C:\temp\tw038\items.py`; data dumps (formulas, effects,
  channels) next to it. "Old formula / new effect" renders: `E:\src\twinkly-renders\release4\` (synthetic sensor
  values). The user then ordered commit and push; no remarks on single effects.
- Next, in this order: check the image build (GitHub Actions) -> the user updates the add-on in HA -> save the six
  effects (`PUT api/wizard`; 0.37.0 drops the new sliders) -> then remove the old formulas and the Formulas tab (keep a
  backup of `formulas.json`; also `examples_live.py`, "Copy to the Formulas tab"). Removing as a separate release 0.39.0
  is proposed by the agent, not decided. Check before removing that channels, themes and `random` still work without it.

## Decisions of the user, 2026-12-13
- The old formulas are deleted together with the Formulas tab (plan step 4). Reading of the agent, not said by the user:
  only after the formulas that need release 4 are rebuilt (spectrum, pulse rings, network comets, signal towers, signal
  stars, zigbee mesh), otherwise those scenes are lost.
- Rings, Spiral, Kaleidoscope, Heartbeat: they already exist as ready Library effects (no sensors), so **update them in
  place** instead of adding new ones. The user wants to see "as is / as it will be" renders first.

## Release 4: gaps (formulas read 2026-12-13, nothing changed in the code)
- "Readings" layer (`app/readings.py`) needs, all off by default: falling caps (spectrum, towers look), colour by value
  (towers, stars, waves; red weak to green strong), weak readings shake / flicker (towers, stars), rings on top of the
  towers. Stars already take their size and waves their speed from the value.
- Pulse rings: probably no code (jump "ring" on jump-only sensors over a dim background): check.
- Network comets: two Meteors layers: check that they can fly in opposite directions.

## Decisions of the user, 2026-12-12
- "Next effect" button: in the header of the web UI; a new `random` pick (not the Library order); all playing garlands.

## Choices made while building 0.35.0 (not discussed; change on request)
- "Times round the tree" 0..6: at N each colour goes N times round (no seam with the wrapped mapping), "Direction" is then
  unused; for candy "Stripes" sets the climb, for colour wave "Colours across".
- Wavy stripes: the value is the sway in periods of the stripes; wobble 2 waves along the stripes, slow drift.
- Third colour: the middle of the palette. Rungs only with 2 strands, white. "6 random variations" skip the new sliders.
- "Fatter on a jump" (helix) and "brighten on a jump" (candy) need no new setting: 0.34.0 push / brighten do it.
- No new ready or saved effects were created and no sensor bound: see the open question.

## Blockers / open questions
- None blocking. Block (c) of step 3 may already be done (see Plan).

## Decision of the user, 2026-12-12 (after 0.35.0)
- **Rebuild the saved formulas as saved Library effects with their sensors** (not done). Ready for it: candy variants,
  helix, triple helix, DNA ladder, rainbow spiral, and those without a gap (Live rain, Rising fire); the others after
  releases 3 and 4. Removing the Formulas tab is still not decided.

## Choices made while building 0.34.0 (not discussed; change on request)
- Colour shift turns the hues of the layer's palette (white and black stay); pattern layers only, not particles,
  simulations or readings; "6 random variations" leave it alone.
- "Brighten": lit parts flare towards white, dark stays dark, within the effect's brightness.
- Push: "to" is the slider value at the top of the jump, it glides back in about 1-2 s. "One sensor per slider" is read
  strictly: a push needs a slider without its own sensor (or the sensor's own) and one push per slider. Loosening it is
  one condition in `layered.clean` and the list in `wzPush`.
- The event dropdown has "brighten" but no push: a sensor only for a jump does that.

## Choices made while building 0.33.0 (not discussed; change on request)
- The action is set in the sensor picker of a slider, a reading or the colours ("on a jump"); the effect's event sensor
  also offers "a ring at a random place" (its old flash stays white, unchanged).
- "Its colour": the reading's colour, else one spread over the palette of the layer / effect; own colour can be picked.
- Ring: starts at a random LED, 0.6 heights/s, lives 2 s. Flash: tints the whole garland, fades with the kick (~1.2 s).
- A sensor bound to two sliders with an action on both fires twice (each with its own colour).

## Choices made while building 0.32.0 (not discussed; change on request)
- One layer kind "Readings" with "Shown as" towers / bars / stars / waves, 1 to 8 readings, each a slider 0..1 that a
  sensor can drive (a new binding is 0 to 1; the real-unit scale is the usual one of the picker).
- Towers are ordered left to right, bars from the top down; stars and waves are placed with "across" / "height" sliders.
- Colours are spread over the palette in the order of the readings.
- No ready effect of this kind is seeded (it says nothing without sensors).

## Decisions of the user, 2026-12-12
- `random` stays and starts the live round; `live:random` is removed (the automation is updated).
- The movies already on the garlands are erased once. The Particles tab is removed.

## Choices made while building 0.31.0 (not discussed; change on request)
- A garland that the wipe or a restart left dark gets a new `random` round.
- A plain turn on with no live effect saved leaves the garland off.
- Unsaved edits survive leaving the editor: "Continue editing" in the Library.
- `api/play` answers 404 to any effect name other than `random` / `live:<name>`.

## Moving formulas to layers: rule of the user, 2026-12-12 (all formulas)
- **No copies.** Wherever a layer pattern or a Library effect already does something alike (`Live candy` / Candy
  stripes, `Live rings` / Rings, `Kaleidoscope live` / Kaleidoscope, and so on), extend and update the existing one
  instead of adding a new one. Something new only where nothing alike exists.
- The user likes the existing effects as they are: keep their present look when the new settings are not used.
- Not all 28 formulas were compared with the patterns yet: list the pairs and the missing features first.
- Example of gaps (compared): Kaleidoscope: hue shift by sensors, flare on a jump; Mandala: own speed per flower, inner
  brightness by a sensor, "breathe" on a jump; Tunnel: the formula is a feedback trail with a burst on a jump.
- **Next block** (step 3b, where the reactions to jumps come from, is done in 0.33.0).

## Formula / pattern pairs (2026-12-12, agreed with the user)
- Checked read-only on 2026-12-12 (add-on 0.32.1): 28 saved formulas = 27 older copies of the live examples under names
  "Live ..." (fixed `hsv` rainbow colours, no `theme` / `pace`; code differences seen are only those) plus "Rising fire"
  (own, no inputs). Saved effects: the ready ones, no sensor bound. Image build of `d984003` was still running; HA had
  0.32.1.
- Candy: Live candy, frosted (+ Glitter layer), wavy, twisted, spiral, christmas spiral. Gaps: "wave" slider, brighten on a
  jump, third colour, seam round a tree (from the code, not looked at).
- Rings, Spiral, Kaleidoscope, Mandala, Tunnel, Heartbeat: colour shift by a sensor, flare on a jump; Spiral colour per
  arm; Mandala speed per flower, inner brightness, breathe; Tunnel is a different picture (feedback trail, burst).
- Double helix: Live helix, triple helix (3 strands), DNA ladder (rungs), background glow, fatter on a jump.
- Colour wave: rainbow spiral (seam). Rain: Live rain, no gap. Twinkle / Slow stars / Glitter: burst of blinks on a jump,
  shooting star along the wire. Flame: Rising fire, no gap.
- Readings: spectrum (falling caps), signal towers (colour by value, shake, rings on top), signal stars (colour and size by
  value, flicker), zigbee mesh (colour by value, speed by value). Pulse rings: jump "ring", needs a sensor without a slider.
  Network comets: two Meteors layers.
- Nothing alike: Live ribbons (new pattern, small). "House live" is a repo example only, not among the saved formulas: not
  ported.
- Agreed: the common features come first: colour shift slider; jump actions "brighten" and "push a slider" (the value jumps
  and glides back); a sensor only for a jump. No two sensors on one slider.
- Agreed order of releases: (1) common features; (2) candy, helix, wave; (3) mandala, stars; (4) readings.
- **Decided after seeing the pictures (replaces "all formulas are ported" and the "trail" look):**
  - The Tunnel pattern stays exactly as it is now. No "trail" look. The old formula "Live tunnel" (example "Tunnel live")
    is deleted, not ported.
  - "Live ribbons" and "House live" are deleted, not ported; no Ribbons pattern.
  - Deleting = the examples in the repo and the saved formulas "Live tunnel" / "Live ribbons" in `/data` (once, on the
    update, safe to repeat, with a backup). Done in 0.34.0.
  - All other saved formulas are ported.

## Plan
1. and 2. done (0.31.0). Releases of "Formula / pattern pairs": (1) done in 0.34.0, (2) in 0.35.0, (3) in 0.36.0, next (4) readings.
3. Three wizard blocks, one release each: (a) "readings" layer: done in 0.32.0; (b) own jump action per
   sensor: done in 0.33.0; (c) Kaleidoscope, Mandala and Tunnel patterns with "mirrors"
   and "trail" sliders (**check first: these patterns and sliders already exist since 0.30.0**, ask what is missing).
4. Then decide about removing the Formulas tab and the old scenes (**the user asked when; not decided**). The real add-on
   has 28 saved formulas, 27 with sensor inputs; they are part of `random` and have no automatic conversion to layers
   (including `Live candy`). Before removing: the user says which to keep, those are rebuilt as layers, then the tab,
   `formulas.json` (keep a backup), `examples_live.py` and "Copy to the Formulas tab" go.

## Earlier decisions (agreed with the user; newer sections win)
- An effect = up to 4 layers (pattern, particles, simulations, readings), blend and masks as in `app/compose.py`. No
  arbitrary Python written in the add-on.
- Editor tabs Colours -> Pattern -> Tune -> Sensors. Visual -> formula only.
- Tree: preview on the real scanned layout, mapping choice (front / from the tip / cone / wrapped). The first real tree
  scan had errors, a re-scan may be needed.
- Sensor picker: one scale in real units, "follow the last 30 minutes", chart with jump marks, reaction, jump
  sensitivity; channels are created and reused behind the scenes.
- UI mockups: a private design canvas of the user (link not kept in the repository).

## Choices made while building before 0.31.0 (change on request)
- Colours belong to the effect; a layer may override them. A jump action is one per effect. Mask edges have no sensor.
- "Copy to the Formulas tab" copies one pattern layer. Channels without users are not deleted.
- Default jump sensitivity of a new binding is 0.25 (channels default 0.12).

## Environment notes
- The PC has Python 3.13 with the add-on packages and Playwright (Edge channel).
- Local end-to-end run: temporary `DATA_DIR` and `OPTIONS_PATH` with devices on an unreachable host, LED layouts as
  `DATA_DIR/layouts/<name>.json`, real sensors via `TWINKLY_HA_BASE` / `TWINKLY_HA_TOKEN` taken from the user environment
  variables `HA_URL` / `HA_TOKEN` (never print the token), then `uvicorn app.main:app`; wait for the port before driving
  it. Temporary files go to `C:\temp\<task>`.
- Add-on version and state from this PC: `update.twinkly_garland_update`; details through the Supervisor websocket command
  `supervisor/api` and an ingress session (`api/status`, `api/wizard`). The add-on log is not readable that way.
- The user tests on the garland from the UI. A release = version in `config.yaml`, `CHANGELOG.md`, push to `main`
  (GitHub Actions builds the image), then an update in Home Assistant.
- Any commit or push needs a new explicit approval.

## Prompt for next session
```
Repository: home-assistant-addons, add-on folder twinkly_garland. Reply to me in Russian.
Read first: twinkly_garland/HANDOFF.md, the repository CLAUDE.md, twinkly_garland/README.md.

Continue release 4: see "Status" of the handoff. 0.38.0 is pushed; check that it is installed, then save the six effects.
No commit or push without my explicit ok.
```
