# Handoff 2026-12-13: 0.39.0 (formula effects removed) pushed; next: clean-up

This repository is public: no IP addresses, tokens or personal data in this file.

## Status
- 0.39.0, the removal of the formula effects and of the round theme: **tested on the PC, committed and pushed on
  2026-12-13; image build and installation not checked**. Any further commit or push needs a new ok.
- Run: all `tests/test_*.py` pass (golden frames: 558 of 564 byte-identical, worst 2 steps, as before the change); a local UI
  run with Playwright on 0.38-style data and a fake garland (tabs, Play, Next effect, garland card, editor steps, Channels;
  only error: the missing favicon.ico). The upgrade moved `formulas.json` and the theme channels aside as written.
- Home Assistant checked read-only on 2026-12-13: 57 automations and 14 scripts read, none names a `live:` effect; the one
  garland automation asks for `random`. Installed there: 0.38.0.
- Library on the real add-on: 60 effects, 53 channels (includes the six saved on 2026-12-13; the data before that save:
  `C:\temp\tw038\backup\`). The user had no remarks on those six; not reported as checked on a garland.
- After the update: channels that only formulas used show "not used" on the Channels tab; delete them only if the user asks.
- Kept although no UI calls them now: `GET api/ha/status`, `POST api/ha/history`, `GET api/live/status` (not in the plan).
- `.claude/rules/twinkly-garland.md` (repo root) still names `formulas.json`; not edited (outside this folder).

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

## Next task: clean up after 0.39.0 (asked by the user on 2026-12-13, not started)
Tidy everything up and put it in order:
1. **Channels:** what is not used is cut out. The user's words: "if we do not use channels, they must be removed". Library
   sensors are stored as channels, so first establish what is used (records without users, the Channels tab, its API, the
   "apply everywhere / here" question in the editor) and ask if the scope is unclear.
2. **API:** remove the endpoints that are not needed any more (known without a UI caller: `GET api/ha/status`,
   `POST api/ha/history`, `GET api/live/status`; check all the others too), with their code, tests and README lines.
3. **`formulas.json`:** if it is not needed, delete it too: the file, its `.bak-*` copies in `/data` and the code that
   handles them. Deleting in `/data` is irreversible and is done by the add-on itself: list the files first.
4. **Leftovers:** dead code, stale names and texts ("scene", "theme", "formula" where no longer true), unused options,
   `.claude/rules/twinkly-garland.md` (still names `formulas.json`), tests, README, CHANGELOG.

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
  sensitivity; channels are created and reused behind the scenes.
- UI mockups: a private design canvas of the user (link not kept in the repository).

## Choices made while building before 0.31.0 (change on request)
- Colours belong to the effect; a layer may override them. A jump action is one per effect. Mask edges have no sensor.
- Channels without users are not deleted.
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

0.39.0 (formula effects removed) is pushed. First check it read-only on the real add-on (version, api/status,
api/wizard, api/channels).
Then do "Next task: clean up after 0.39.0" of the handoff: clean everything up and put it in order; cut out channels
if we do not use them; remove the API endpoints that are no longer needed; delete formulas.json (and its backups) if
it is not needed. Show me the list of what will be removed before removing it.
No commit or push without my explicit ok.
```
