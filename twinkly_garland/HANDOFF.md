# Handoff 2026-12-13: 0.41.0 (sorting, "?" texts, Russian) committed and pushed; not installed

This repository is public: no IP addresses, tokens or personal data in this file.

## Status
- 0.41.0 asked by the user (three tasks): sorting of the Library (as saved / name / base pattern), a click "?" next to every
  setting, a switchable Russian UI. **Committed and pushed with the user's ok, not installed.**
- Run: all `tests/test_*.py` (new `test_ui_texts.py`) and `edge_cases.py` pass; a local UI run in Edge at phone width with a
  copy of real effects and real sensors (sorting, "?" on every tab, both languages, no JS errors, no English left in the
  Russian UI but the language switch's label). Not run: the Docker image, the real add-on, a phone, the Scan tab with a
  camera (its Russian status texts were not seen on screen); the checkbox-label CSS fix was not looked at again.
- 0.40.0 is committed and pushed; whether it is installed and fine on the real add-on was **not checked** in this session.
- PC copies of the data before 0.39.0: `C:\temp\tw038\` (formulas included; delete when 0.40.0 is checked).

## Performance review, 2026-12-13 (analysis only, no code changed)
Read-only check: 0.41.0 is installed and running (this replaces "not installed" above), 2 garlands x 600 LEDs at 18 fps,
frame 2 ms on the Pi, add-on CPU p50 2.4 %, p95 7.9 %. Frame compute is not a bottleneck. Found, none fixed, the user has
not chosen yet:
1. `hadata.Watcher.get` fetches synchronously inside the frame loop while an entity was never read (deleted sensor, HA down).
2. `device.tree_polar` is O(n^2); `render_layout` calls it twice on every thumbnail / start, no cache (22-42 ms on the PC).
3. Library: every thumbnail canvas animates, also off screen (~1.1 ms a draw with 4x CPU throttling).
4. Thumbnails are recomputed on every page load and poll all sensors of the library (28) for 2 minutes.
5. One new HTTP connection per sensor per second; history fetched sensor by sensor at every start.
6. `_lut` rebuilds the palette array on every call, `frame_bytes` uses `nan_to_num` per channel (patterns ~40 % faster).
7. MQTT `available` is published every second per garland; uvicorn access log is on; no gzip; frame loop paces by sleep,
   not by deadline; editor preview does not pause on a hidden tab.

## 0.42.0, 2026-12-13: chart-like effects removed (committed and pushed with the user's ok, not installed)
- Asked by the user: "Equalizer bars", "Home spectrum" and "Signal towers" deleted on the real add-on through its API
  (50 -> 47 effects; copy before: `C:\temp\twbars\wizard.json`, PC only); the pattern "bars" and the Readings looks
  towers / bars removed from the code, with a migration (`layered.drop_removed`).
- Run: all `tests/test_*.py` and `edge_cases.py` on a copy of the last commit plus only these changes. Not run: the UI in a
  browser, the Docker image, the real add-on.

## How the texts work (0.41.0)
- Client only; the API, MQTT and the add-on stay English. `app/static/i18n.js`: `T()` (the English text is the key), `N()`
  marks a constant, `TS()` translates messages of the add-on (`RU_SERVER`, `RU_PATTERNS` in `ru.js`).
- "?" texts: `help.js` / `ru-help.js`, keys `param.<type>.<key>` or `param.<key>`. `tests/test_ui_texts.py` fails on a
  missing or left-over text.
- Effect and garland names are never translated (user). The add-on log stays English.

## Next
1. Check that the image build succeeded.
2. After the update check read-only: version, `api/status`, `api/wizard` (effects and their sensors present); ask the user to
   look at a garland and at the Russian UI on the phone.

## Decisions of the user, 2026-12-13
- Library clean-up (done on the real add-on through its API, 60 → 50 effects): deleted Candy stripes, Twisted candy,
  Spiral candy, Double helix, Rising flames, Glitter, Slow stars, Rain, Twinkle, Signal stars (copies of another effect
  of the same base pattern, mostly the same one without sensors). Ready effects do not come back once deleted. A copy of
  the library before the deletion: `C:\temp\twdel\library-before-delete.json` (PC only). Group renders with the reasons:
  `E:\src\twinkly-renders\groups\index.html`.
- Sensors (rule of the user): **no sensors of the PCs** (CPU/GPU load, PC socket power): the PCs are often off. Use sensors
  that are always there and move: the Pi itself (System Monitor, `perf_*` command-line sensors), the add-ons' CPU %,
  Zigbee/Thread data and signal quality, the energy meter, the weather. 17 Library effects were rebound accordingly on the
  real add-on (`weather.forecast_home_2` → `weather.forecast_home`, the hot-water RSSI to the `esp_32_meters` one); the
  add-on's sensor picker reads all new ones. Copy before: `C:\temp\twdel\library-before-sensors.json` (PC only).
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

0.41.0 (Library sorting, "?" texts, Russian UI) is pushed. If it is installed, check it read-only
on the real add-on (version, api/status, api/wizard). No commit or push without my explicit ok.
```
