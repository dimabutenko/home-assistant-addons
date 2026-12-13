# Handoff 2026-12-13: 0.40.0 (clean-up) committed and pushed; not installed

This repository is public: no IP addresses, tokens or personal data in this file.

## Status
- 0.40.0 (clean-up, list approved by the user on 2026-12-13): **committed and pushed with the user's ok, not
  installed**. Channels are gone (settings inside each binding, `app/sensors.py`), unused API, one-time upgrades from
  0.33 and earlier, dead code and unused options removed; `app/cleanup.py` deletes the old files in `/data`.
- Run: all `tests/test_*.py` and `edge_cases.py` pass; frames of the 60 real effects (88 bindings) are byte-identical
  before and after the move (copy of the real data, fake sensor values); a local UI run with the real sensors (tabs,
  editor, sensor chart, save). Not run: the Docker image, the real add-on, a garland.
- On the real add-on on 2026-12-13: 0.38.0 installed (0.39.0 image built after that check, never checked there).
  `rest_command` in the Home Assistant YAML was not checked (SSH: host key verification failed); automations and scripts
  only ask for `random`.
- Kept copies of the upgrade in `/data`: `wizard.json.bak-channels`, `channels.json.bak-channels`.
- PC copies of the data before 0.39.0: `C:\temp\tw038\` (the formulas included; delete when 0.40.0 is checked).

## Next
1. Check that the image build succeeded.
2. After the update check read-only: version, `api/status`, `api/wizard` (60 effects, their sensors present); ask the
   user to look at a garland.

## Decisions of the user, 2026-12-13
- The old formulas are deleted together with the Formulas tab.
- Round theme: remove. "Show the formula": remove.
- Rings, Spiral, Kaleidoscope, Heartbeat: ready Library effects are **updated in place**; show "as is / as it will be"
  renders first.

## Rules of the user for effects
- **No copies:** where a pattern or a Library effect already does something alike, extend it; keep the present look when new
  settings are not used.
- "Live tunnel", "Live ribbons", "House live" were dropped on purpose (not ported); the Tunnel pattern stays as it is.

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
- None.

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

## Earlier decisions (agreed with the user; newer sections win)
- An effect = up to 4 layers (pattern, particles, simulations, readings), blend and masks as in `app/compose.py`. No
  arbitrary Python written in the add-on.
- Editor tabs Colours -> Pattern -> Tune -> Sensors.
- Tree: preview on the real scanned layout, mapping choice (front / from the tip / cone / wrapped). The first real tree
  scan had errors, a re-scan may be needed.
- Sensor picker: one scale in real units, "follow the last 30 minutes", chart with jump marks, reaction, jump
  sensitivity; no channels (removed in 0.40.0 at the user's request).
- UI mockups: a private design canvas of the user (link not kept in the repository).

## Choices made while building before 0.31.0 (change on request)
- Colours belong to the effect; a layer may override them. A jump action is one per effect. Mask edges have no sensor.
- Default jump sensitivity of a new binding is 0.25.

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

0.40.0 (clean-up, channels removed) is pushed. If it is
and installed, check it read-only on the real add-on (version, api/status, api/wizard: 60 effects with their sensors).
No commit or push without my explicit ok.
```
