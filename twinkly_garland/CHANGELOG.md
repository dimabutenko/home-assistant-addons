# Changelog

## 1.6.9

- **A garland that leaves a connection unanswered no longer holds everything up.** A new effect could wait about two
  minutes for one such connection, and Home Assistant reported a timeout of `api/play`. A call to a garland now takes at
  most 3 s to connect and 10 s for the answer. A live effect is given up after 30 s without an answer.
- **The log tells more about it:** `no connection from port ...; a second try answered/failed` (at most once a minute for
  a garland). If the garland does not answer at the very start of an effect, the start now ends with an error.

## 1.6.8

- **A slow change of the effect is explained in the log.** Sometimes starting a live effect takes a minute or more, and
  Home Assistant reports a timeout of `api/play`. The effects behave as before; the add-on now writes down what it
  waited for: `slow start: ...` with the time of every step (longer than 5 s), `start still running after 20 s` with
  where every part of the program stands, and `slow ping` for a garland that answered late.

## 1.6.7

- **Base images updated.** Python 3.12 -> 3.13 (the runtime of the add-on) and Node 24.22.3 -> 24.24.0 (only builds the web files).
  Every pinned dependency has a ready wheel for Python 3.13 on aarch64 Alpine (checked); Python 3.14 is not used because
  `numpy==2.1.3` has no wheels for it. No change in the code, options or privileges.

## 1.6.6

- **The page opens sooner.** The first load brings the Library only (915 kB of program and styles instead of 1315 kB);
  the other pages follow right after it. Your browser keeps these files until the next update instead of asking for them
  again.

## 1.6.5

- **The preview in the editor is smooth, also away from home.** It runs at the "Live frames a second" of the garland
  (before: at most about 10, and slower on a distant connection).

## 1.6.4

- **Random variants appear more than twice sooner.** The same request may give another set than before.

## 1.6.3

- **The first opening of the Library and Templates is quicker.** The add-on draws the missing pictures ahead: after its
  start and after you change an effect, a palette, a garland setting or a layout. It works slowly, and slower still
  while an effect plays, so that the garlands keep their pace. All pictures are drawn once again after the update.

## 1.6.2

- **The pictures in the Library, Templates and random variants are more than twice lighter to load.** They look and
  move the same: the same LEDs and frames, sent packed, with colours in slightly coarser steps. All pictures are drawn
  once again after the update.

## 1.6.1

- **The pictures in the Library and Templates no longer load again and again.** The add-on keeps them on disk (not in
  the backups) and your browser keeps them too; a picture is drawn again only when the effect, the layout, its palette
  or the way of drawing changes. A picture of an effect with sensors shows their values of the time it was drawn.
- Your effects are loaded first, then what follows on the page; a waiting card is still, without a spinner.

## 1.6.0

- **Random variants have their own panel** (the dice button in the editor): beside the page on a wide screen, a sheet
  under the preview on a phone. Six moving pictures; a tap shows one in the preview (and on the garlands in try-on).
  Nothing is saved until you press Save.
- **How much to change:** *Tweak* (settings a little, close shades), *Remix* (settings, colours, behaviour and mixing
  of the layers) or *Anew* (other patterns too: a calm base and a bright top).
- **Keep** what you like: the colours, the speed, any layer. Sensors always stay.
- **Again** makes six others, **More like this** six around the one you took, arrows go back to earlier sets, and
  **As it was** brings back the effect you opened the panel with.
- Better variants: dull, glaring, flashing and nearly still ones are left out, and the six shown differ from each other.
- **Shooting star** on a sensor jump now falls from above, each with its own angle and speed.

## 1.5.0

- **Try on:** a new button in the editor plays the effect you are editing on one, several or all garlands, live. Changes,
  "try by hand" and "test a jump" are seen on them at once, nothing has to be saved.
- While it is on, automations, Home Assistant and the other buttons do not switch these garlands; the last command that
  came is carried out when try-on ends. Without one a garland goes back to what it did before.
- It ends with "Turn off", when you leave the editor or close the page, and by itself 2 minutes after the page is gone
  (no connection, a sleeping phone). The screen is kept on where the browser allows it (over https).
- The editor has no "Save and play" and "Stop" buttons any more: try an effect with "Try on", save it with the Save
  button, play it from the Library.

## 1.4.0

- **One effect flows into the next one.** On a garland that is playing, the old picture now fades into the new one: a new
  choice, "random", "Next effect", Home Assistant, MQTT, a restart after saving. The time is set on the page Garlands
  ("Smooth change of effects", 0 to 10 seconds, **3 by default**; 0 = at once, as before).
- **No more "Create effect" window.** **+** in the Library makes a new effect from scratch at once; the small **⋯** above it
  unfolds **From a template**. A copy of an effect of the add-on is still made by "edit"; a copy of your own effect can no longer be made.

## 1.3.0

- **Templates have their own page** in the menu; the Library keeps My effects and Effects of the add-on. **Create effect**
  offers "From scratch", "From a template" (opens that page) and a copy of an existing effect.
- **Every effect of the Library shows whose it is:** a puzzle piece for the add-on's, a person for yours.
- **Effects of the add-on cannot be changed any more:** "edit" opens a copy, which is saved as yours. They can still be
  deleted, and a deleted one does not come back. The ones you changed before stay as they are now.
- "Falling balls" and "Billiard balls" move to "Effects of the add-on". A copy of the old file is kept
  (`wizard.json.before-1.3`).

## 1.2.0

- **The Library has three groups:** My effects, Effects of the add-on and Templates.
- **Templates** are new: one plain starting point for every pattern, without sensors. They are not played on garlands and
  cannot be changed or deleted; a tap makes a new effect from one. **Create effect** offers them too.
- Every effect you already have stays. One that still has the name the add-on gave it is in "Effects of the add-on", every
  other one, and every new, copied or renamed one, in "My effects". A copy of the old file is kept
  (`wizard.json.before-1.2`).

## 1.1.0

- **New page "Sensors":** pick which entities of Home Assistant the editor offers. On a computer two panels (all the others
  and the selected ones), on a phone two tabs; search, filters by area and by type.
- **The sensor field of the editor now lists only the selected entities.** With nothing selected it is empty and links to
  the page.
- Every entity shows its last 24 hours (the range of its numbers and how often it changed); both lists can be sorted
  by name, value now, changes, width of the range or number of peaks.
- A small chart of the day under every number, and a filter by peaks (a jump of a quarter of the day's range): rare,
  many or none.
- The first list is made from the sensors the saved effects already use (new file `/data/picked.json`). Effects keep their
  sensors, selected or not.

## 1.0.0

- **The new page is the only one.** It opens from the sidebar at the main address (the old `next/` address leads there);
  the old page is removed.
- The effects, palettes, sensor settings and layouts in `/data` are not touched.

## 0.65.0

- **New page:** "Scan". The same camera work and decoding as on the old page (now `static/scanrun.js`, used by both pages):
  scan, camera check, light test, result, apply, saved layouts, kept photos.
- On the new page the result is written to the garland that was scanned, even if "Preview on" was changed afterwards, and
  leaving the page during a scan asks first and stops it.
- Both pages: a few messages of the scan that stayed English are translated.

## 0.64.1

- **New page, "Garlands":** "Edit this effect" and "Stop live effect" are two icon buttons in one row, the text is in the
  tooltip.

## 0.64.0

- **New page:** "Garlands" and "Palettes". Garlands: state, the live picture, "Edit this effect", stop, frames a second,
  shape, back dimming, real size. Palettes: the list and the editor of one (a page of its own on a phone); unsaved changes
  are asked about before they are dropped. "Scan" is still on the old page.

## 0.63.0

- **Removed:** the pattern "Readings", from the add-on and from both pages.
- At the first start, "Readings" layers are taken out of the saved effects, with their sensors and the pushes aimed at
  them. **An effect with no other layer is deleted.** A copy of the file is kept as `/data/wizard.json.before-0.63`.

## 0.62.1

**New page (prototype).**
- The pictures of the effects no longer wait until every garland has answered (an offline one takes seconds).

## 0.62.0

**New page (prototype).** The whole effect can now be made in the new editor.
- A layer: its pattern (moving pictures of all of them), a button by the layer tabs to add one, move lower, remove;
  "Readings": add and remove a reading, its place.
- "Whole effect": colours (one set, blended or in steps by a sensor, own colours, thresholds), "When a sensor jumps",
  sensors only for a jump, and the list of everything that follows a sensor.

## 0.61.2

**New page (prototype).**
- "Save" and "Create effect" floating buttons are icons with tooltips.
- The line between the drawer and the page is drawn.

## 0.61.1

**New page (prototype).**
- The button that folds the drawer is in its own header, left of "Twinkly"; the drawer and the header have one colour and
  are parted by lines.
- A divider in the header between the garland controls and the look of the page.
- Editor: the other actions unfold above the floating button as smaller buttons with tooltips ("Delete" is red).

## 0.61.0

**New page (prototype).**
- The drawer and the header are on every page, the editor too; on a wide screen the drawer folds to its icons.
- Editor: "Save" is a floating button, shown only while the effect differs from the saved one (a value put back counts
  as no change). Next to it, or instead of it, a button with "6 random variations" and "Delete". "Rename" is the pencil
  by the name.
- Light or dark, theme and density are buttons at the right of the header (on a phone in the drawer); the language and
  "Old page" are at the bottom of the drawer. The header menu is gone.
- The label of the field in "Rename" is no longer cut off.
- The value over a slider fits, however long it is.

## 0.60.0

**New page (prototype).**
- The sections are in a side drawer instead of tabs: always open on a wide screen, behind the menu button otherwise.
- "Create effect" is a floating button at the bottom right.
- The filter is a search field with a clear button, the order is a menu; tooltips, a progress bar while the page or
  "Next effect" is working, "Nothing found" for an empty filter.

## 0.59.0

**New page (prototype).**
- It opens on the Library: all effects with moving pictures, a filter and the order, "Create effect" (from scratch or a
  copy), play, edit and delete, and which garland plays which effect. Only the pictures on the screen move.
- The header has "Preview on", "Next effect" and the menu (language, light or dark, theme, density); on a phone the tabs
  are icons.
- The editor opens from the Library and has a way back; unsaved changes stay ("Continue editing").
- "Garlands", "Palettes" and "Scan" are still on the old page only.

## 0.58.0

**New editor (prototype).**
- The menu has "Light or dark": as the system (default), light or dark.
- The mouse wheel over a slider moves it, without a click first.
- "Test" of a sensor: going back to the real sensor is a reset button to the right of the slider.

**Effects.**
- Every layer (but "Readings", "Twinkle", "Noise", "Slow stars" and "Glitter", where moving means nothing) has "Centre, across" and "Centre height". A pattern is drawn around the new centre; the
  picture of balls, sparks and the other simulations is moved, what leaves one edge coming back at the other. At 0.5
  nothing changes, and a sensor can drive either slider.
- The default centre height of "Ripples", "Pinwheel" and "Radar sweep" is 0.5, the middle (it was 0.4). Saved effects
  with 0.4 get 0.5 once; the file from before is kept as `wizard.json.before-0.58`.

## 0.57.0

**New editor (prototype).**
- The button of a setting with a sensor takes the whole width and shows the name of the sensor, the value of the setting
  now, its range and what a jump does.
- The sensor field opens a list of all entities, to scroll through or to search.
- The background of the preview is any colour, picked with a button on it (it replaces the light / dark switch).
- Every button, option and label starts with a capital letter, in English and Russian.
- "Test" of a sensor says what it does: the slider follows the real sensor until moved, then shows the value set by hand
  and a button back to the sensor; "Test a jump" is off while nothing is set to happen on a jump.

## 0.56.0

**New editor (prototype).**
- Fields and selects have an outline with the name in its break instead of a filled background.
- A slider shows its value in a bubble. Click a slider, then the mouse wheel or the arrow keys move it step by step.
- On a phone the sensor of a setting opens as a sheet from the bottom, under the preview.
- The menu has the colour theme (azure by default) and the density.
- The preview can have a light background; its card is as wide as the garland and stands in the middle.

## 0.55.1

**New editor (prototype).** On a phone the tabs of an effect with several layers are numbers, so all of them fit; the
name of the chosen layer stands above its settings. The title of the sensor panel no longer repeats the name of a setting that is called like its
layer.

## 0.55.0

**New editor (prototype).** Play and stop stand next to the garland in the header. The page has one scroll: the sensor
panel is a column of the page (it no longer slides in) and scrolls with it. Its title no longer mixes with the content
under it.

## 0.54.0

**New editor (prototype).** A thin line parts the settings inside a card. The garland, play and stop are in the header;
the effect is picked on the page. On a computer the sensor of a setting opens in a panel that slides in from the side and
moves the page over instead of covering it; the page keeps its own preview. A phone still has a separate screen.

## 0.53.0

**The new editor (prototype) is redone for a phone.** "Save" is in the header, saves the whole effect and is active only
with unsaved changes. The preview stays on screen while the settings scroll. A tab for every layer and one for the whole
effect (brightness, meant for); the settings are grouped in cards. The sensor of a setting opens on its own screen (a
panel on the right on a computer) with the preview. Rename, delete, random variations, language and the old page are in
the menu.

## 0.52.0

**Prototype of a new editor** in Angular Material (Material 3): link "New editor (prototype)" in the header of the page.
One screen: an effect of the Library with its live preview, the panel under it, the settings of a layer and the panel of
a sensor, in English and Russian, light and dark. The old page stays the main one; effects saved in the prototype are
the same effects. The image is now built in two stages (the front end with Node, only the built files are kept).

## 0.51.0

**12 more ready effects**, denser and sharper than those of 0.50.0: Neon static, Crackling hearth, Champagne, Crests,
Summer meadow, Colour storm, Rainbow swing, Polar curtain, Whirlpool, Order and chaos, Shockwaves, Peppermint. They are
added once and join `random`. Saved effects look as before.

- Two new kinds of layers: **Noise** (random brightness of every LED, optionally red, green and blue apart) and
  **Logistic map** (from order to chaos and back). Each also gets a one-layer effect in the Library.
- "Fireworks" has a new setting **Rings without rockets**.

## 0.50.0

**23 ready two-layer effects** in the Library: a calm base with a bright top, each following a sensor. They are added
once (a deleted one does not come back) and join `random`. Saved effects look as before.

- "Ripples" has a new setting **Wave sources**: with 2, light stays where the waves of two centres add up.
- "Sparks" with own clocks has a new setting **Faster higher up**: waves like those of a row of pendulums.

## 0.49.0

**"On a tree" is set for every layer** (in Tune), so a base can wrap round the tree while the layer above spreads from the
tip. Saved effects keep their way in every layer (a copy of the file as it was: `/data/wizard.json.before-0.49`).

- Rings, shooting stars and the other answers to a sensor jump now go over the LEDs where they really hang. Before, an
  effect laid "from the tip", "around the cone" or "wrapped" drew them in that laid-out picture, so they look different
  there; everything else looks as before.

## 0.48.0

Sparks **after nature** (new choices in "What the sparks do"). Saved effects look as before.

- **Wind in leaves** (gusts crossing the crown), **coals** (a breath of air fans them, the colour follows the heat),
  **drops on water** (rings that weaken and add up), **sunflower** (opens along the golden angle).
- New settings: gusts, breaths or drops a second, their strength and how long they last. All sliders can follow a sensor;
  "Number over time: slow wave" makes them come and go. A jump causes one more gust or drop, or a flurry of breaths.

## 0.47.0

Sparks that **move and react to each other** (new choices in "What the sparks do"). Saved effects look as before.

- **Runners** up upright lanes, points **pushing apart**, **colliding** with a ring of light, a **chain reaction** over
  neighbouring LEDs, a **flock**.
- New settings: number of points, speed, size, trail; for the chain how readily it spreads, how often a new one starts and
  how fast it moves. All sliders can follow a sensor. A jump of a chain reaction starts more chains.

## 0.46.0

A new layer, **Sparks**: lights that stay in place, built from independent settings. Saved effects look as before.

- **What they do:** sparks that come and go, filling up and leaving one by one, stars at dusk (bright first), rain drops.
- **Where they are born:** anywhere, never side by side, in flocks, round a moving height; they can follow the pattern of
  the layer below.
- **Rhythm:** each swells and dies on its own, a new set several times a second, or own clocks (random, golden ratio,
  falling into step).
- How many (steady or a slow wave), strength (equal, spread, rare bright), twinkle, colours; every slider can follow a
  sensor, settings without use for the chosen variant are hidden.
- The layer is mixed "on top" from the start. A ready effect "Sparks" appears in the Library (once).

## 0.45.0

A shorter "Pattern" step in the editor. Effects and pictures are the same.

- Once a pattern is chosen, the list of patterns folds away: the layer shows the chosen one and **Change pattern** opens
  the list again. The list starts open only for a new effect and for a layer just added with "+ Layer".

## 0.44.0

First step towards effects of two layers: a calm base and sparks on it. Saved effects look as before.

- **Mixing "on top":** a lit LED of the layer replaces the one below by as much as it is lit, a dark one leaves it, so
  bright points keep their colour over a base.
- **Base brightness** (every layer, off by default, can follow a sensor): all LEDs of the layer at one brightness, set as
  the eye sees it, in the colours of the layer; dark places get the middle colour of the palette.

## 0.43.0

Speed and smoothness; the pictures on the garlands are the same.

- **Sensors** come over the Home Assistant websocket (`subscribe_entities`): a change arrives at once, instead of one
  request a second for every sensor. A sensor that does not answer (deleted, renamed, Home Assistant restarting) no
  longer holds up the frames. The first value after a start is not taken for a jump. New dependency: `websockets`.
- **Start:** the histories of all sensors of an effect are read in one request.
- **Tree:** the layout of a tree is computed about once, not for every thumbnail and every start.
- **Library:** only the thumbnails on the screen move; thumbnails are kept for 10 minutes and show the sensor values of
  that moment; drawing them does not subscribe to the sensors.
- **Scan:** the photos are decoded in a background worker, the page stays responsive.
- Patterns take less time to compute; frames are sent by a schedule, without drift.
- Fewer idle requests: MQTT availability only on a change, no access log, the Garlands tab looks once a second when
  nothing plays, the editor preview pauses on a hidden tab, offline garlands are asked all at once.

## 0.42.0

- **Removed:** the pattern "Equalizer bars" and the "towers" and "bars" looks of the "Readings" layer, together with
  "Falling caps" and "Rings over the tops": chart-like pictures are static and leave most of a tree dark.
- Saved effects: a "Readings" layer shown as towers or bars is now shown as stars. "Equalizer bars" layers are taken out
  at start (an effect with no other layer goes too); the file before that is kept as `/data/wizard.json.before-0.42`.

## 0.41.0

- **Library:** sorting of the effects: as saved, by name, by base pattern (the kind of the first layer). The choice is
  remembered in the browser.
- **"?" next to every setting** (effect editor, sensor picker, Garlands, Palettes, Scan): what it means, how it behaves and
  an example. Opens with a click, so it works on a phone. They replace the hover tooltips of those settings.
- **Russian interface:** a language switch in the header (English by default, remembered in the browser). The pages, the
  "?" texts and the messages of the add-on are translated; effect and garland names and the HTTP API are not.
- A garland that could not play is now named with its error instead of the raw JSON.
- The pictures of the effects do not change.

## 0.40.0

- Channels are gone, with the Channels tab and the "change everywhere / only here" question: every slider, reading and
  colour choice of an effect keeps its own sensor settings. Stored channels move into the effects on the first start
  (`wizard.json` and `channels.json` are kept as `*.bak-channels`); frames do not change.
- Removed API: `api/channels*`, `api/ha/status`, `api/ha/read`, `api/ha/history`, `api/live/status`, `GET api/devices`,
  `api/devices/<name>/layout/refresh`, `api/scan/state`, `GET api/scan/dump/<id>/<file>` (the zip stays).
- Deleted from `/data` at start-up: the formula effects and their backups, the backups of older upgrades.
- Removed: the upgrades from 0.33 and earlier (stored effects, particle effects, erasing movies on the garlands), the
  unused options `auto_ensure`, `ensure_interval_min`, `scan_lights`, and dead code.

## 0.39.0
- **Formula effects are removed:** the Formulas tab, the saved formulas, "Show the formula" / "Copy to the Formulas tab" and
  their API (`api/formulas*`, `api/live/preview/start`, `api/channels/adopt`, `api/wizard/formula`). Everything is made in the
  Library now.
- **The theme of a round is removed:** no `pace` / "Theme palette" channels, and `random` no longer picks a palette and a speed.
- On the first start `formulas.json` is moved to `formulas.json.bak-formulas`; `channels.json` is copied to
  `channels.json.bak-formulas` before the two theme channels leave it. Channels that only formulas used stay and can be deleted
  on the Channels tab.
- **Automations:** `live:<name>` of a removed formula now answers "unknown effect"; use the Library effect instead.
- The pictures of the Library effects do not change.

## 0.38.0
- **Readings:** new sliders "Colour by value" (the palette is then the scale from weak to strong), "Weak ones flicker",
  "Falling caps", "Rings over the tops" and "Small sharp stars".
- Effects without these settings look as before.

## 0.37.0
- **Spiral:** new slider "Own colour per arm".
- **Heartbeat:** new slider "New colour every beat".
- Effects without these settings look as before.

## 0.36.0
- **Mandala:** new sliders "Inner flower, own speed", "Inner flower brightness" and "Flower size". For flowers that breathe on a jump, push "Flower size".
- **Two new actions on a jump:** **burst of blinks** (LEDs all over the garland blink quickly) and **shooting star** (it runs along the wire). Both are also in "When a sensor jumps".
- Effects without these settings look as before.

## 0.35.0
- **Next effect:** a button at the top of the page. Every garland that is playing gets another random effect, with a new palette and pace.
- **Candy stripes:** new sliders "Wavy stripes", "Colours in turn" (2 or 3; for red, green and white pick three own colours) and "Times round the tree".
- **Double helix:** new sliders "Strands" (2 or 3), "Rungs" (the DNA ladder) and "Background glow". For strands that get fatter on a jump, push the slider "Strand width".
- **Colour wave:** new slider "Times round the tree".
- "Times round the tree" above 0 winds the colours round a tree without a seam (lay the effect "wrapped"); the direction slider is not used then.
- Effects without these settings look as before. "6 random variations" leave the new settings alone.

## 0.34.0
- **Colour shift:** every pattern layer has a new slider that turns its colours round the colour wheel (white and black stay). A sensor can drive it like any slider.
- **Two new actions on a jump:** **brighten** (the lit parts flare up; also in "When a sensor jumps") and **push a slider** (the value jumps to where you set it and glides back). A slider takes one sensor: a push needs a slider without its own sensor, or the sensor's own one.
- **Sensors only for a jump:** in the Sensors step, up to 8 sensors that drive nothing and only react to their jumps.
- Effects without these settings look as before.
- **Removed formulas:** the examples "Tunnel live", "Live ribbons" and "House live". On the first start the saved formulas "Live tunnel", "Tunnel live", "Live ribbons" and "House live" are deleted, once (copy: `formulas.json.bak-removed`). An automation that plays one of them by name has to be changed. The Tunnel pattern is unchanged.

## 0.33.0
- **Every sensor of an effect can react to its own jumps:** open a sensor (of a slider, a reading or the colours) and choose **on a jump**: a ring at a random place or a flash of the whole garland. The colour is that of the reading, else one of the effect's colours, or your own.
- **"When a sensor jumps"** has a new choice, a ring at a random place.
- Effects without these settings look as before.
- **A picture of "On a tree":** the **?** next to it (effect editor and Formulas tab) shows stripes, diagonals and rings on a wall and on a tree in all four ways.
- **Every effect is meant for walls and trees:** on the first start the saved effects and formulas that were limited to one of them are set to "any" (copies: `wizard.json.bak-shapes`, `formulas.json.bak-shapes`). "Meant for" under the preview limits an effect again. New ready effects and examples are "any" too.

## 0.32.1
- **Fixed: two effects could stream to one garland at once**, taking turns, and Stop reached only one of them. It happened when a second start (a click, `random` from an automation or the light) came while the first was still being prepared. Starts and stops of one garland now run one after another; Stop pressed during a start stops the effect that was starting.

## 0.32.0
- **Garlands tab shows each garland live:** the frame that is being sent to it, on its LEDs as they hang, and **Edit this effect** opens the editor of what it plays.
- **New layer "Readings":** up to 8 values, each with its own place and colour, shown as towers, bars, stars or wave sources ("Shown as" in Tune). Every reading has a sensor button like any slider (one scale in real units or "follow the last 30 minutes"); without a sensor it shows the level of its slider. Stars and wave sources are placed with "across" and "height". There is no ready effect of this kind: it says nothing until sensors are picked.

## 0.31.0
- **Breaking: stored effects (movies) are gone.** Every effect is computed by the add-on and streamed to the garland. The Editor and Particles tabs, "On the garland", "In rotation", Sync and `api/instances|effects|gallery|preview|ensure|particles` are removed.
- **Breaking: `random` starts a live round** (what `live:random` did); **`live:random` is removed**. Change automations that use `live:random`. `effect` is `random` or `live:<name>`.
- **On the first start the movies on every garland are erased** (also ones made with the Twinkly app). `instances.json` and `seeded.json` move to `/data/backup-stored-effects/`.
- **Library** lists the effects with live previews (play, edit, delete). **Create effect** opens the editor from scratch or from an existing effect. The Wizard tab is gone.
- **Garlands** is a new tab with the device cards.
- The particle effects became Library effects with a "Balls" layer (same sensors), so they join `random` now. `particles.json` is kept as `particles.json.bak`.
- A renamed palette is renamed in the effects too.
- A garland left streaming when the add-on stopped gets a new `random` round at the next start.
- The options `auto_ensure` and `ensure_interval_min` are unused.

## 0.30.0
- **Wizard: three more patterns:** Kaleidoscope, Mandala and Tunnel, with "Mirrors" and "Trail" sliders.
- **Ready effects.** On the first start every kind of layer of the wizard is saved once as an effect under its own name, so it is in the effect list and in `live:random` without any set-up. They follow no sensors (add them in the wizard). Effects built round a centre (Spiral, Pinwheel, Radar sweep, Kaleidoscope, Mandala, Tunnel) are meant for a wall. A deleted one does not come back; a name already taken is left alone; the old `wizard.json` is kept as `wizard.json.bak`.

## 0.29.0
- **Turning a garland on starts `live:random`** (the Home Assistant light switched on without an effect). Before, it played the stored movie; that is still what happens when no live effect can start. A garland that is already on is left as it is.

## 0.28.0
- **`live:random` picks wizard effects too**, together with the formulas that have inputs. Every saved wizard effect joins the rotation.
- Wizard: **Meant for** (any / wall / tree) under the preview decides which garlands a round may give the effect to. Effects saved earlier count as "any".
- A wizard effect keeps its own colours in a round; the theme of the round still applies to the formulas on the other garlands.

## 0.27.0
- **Wizard: the rest of the stored effects.** New patterns: Ripples, Candy stripes, Pinwheel, Slow stars, Glitter, Breathing colours, Thunderstorm, Rain, Equalizer bars, Scanner, Double helix, Checkerboard, Radar sweep, Heartbeat. New particles: Confetti (a jump throws a handful more). All run live and every slider can follow a sensor. Every stored effect now has a live counterpart.
- Differences from the stored ones: lightning strikes at random moments and places; bars have a height slider; confetti spots are placed anew each time.

## 0.26.0
- **Wizard: four more patterns from the stored effects:** Colour wave, Plasma, Drifting clouds, Ocean waves. They run live, every slider can follow a sensor, and the speed can be turned both ways. The clouds are now made of noise instead of five sine waves.
- With Flame, Aurora, Snow, Meteors and Fireflies of 0.24.0 and 0.25.0 every effect of the porting list has a live counterpart. The stored effects are still there.

## 0.25.0
- **Wizard: eight new kinds of layers.** Particles: Snow (with drifts that grow and melt), Fireworks, Meteors, Fireflies (can fall into one rhythm). Simulations: Rain on water (rings come back from the edges and add up), Lava lamp, Real fire, Aurora. Every slider can follow a sensor, and the layers can be mixed with each other and with the patterns.
- A jump of a sensor does something in each of them (a gust of snow, a salvo, a meteor shower, all fireflies light up, a splash, the lava boils up, a flare, a surge of light).

## 0.24.1
- **Wizard: the choice how an effect lies on a tree is under the preview**, visible on every step (it was at the bottom of Tune). For a garland that is not set as a tree a note says where to set it.

## 0.24.0
- **Wizard tab (first version): layered live effects without formulas.** An effect is 1 to 4 layers: a pattern (Stripes, Rings, Spiral, Flame, Twinkle) or Balls, mixed with the blend modes and masks of the effect editor. Four steps: Colours, Pattern, Tune, Sensors (in order for a new effect, any order when editing). Start from a gallery of live previews, "6 random variations", save, play on a garland; `live:<name>` in the effect list (`live:random` does not pick these yet).
- **Sensors are picked at the slider.** Search the entity, one scale in real units ("at 300 W -> 0.25, at 2300 W -> 0.80") or "follow the last 30 minutes", a chart of the last 30 minutes with the jumps marked, reaction instant / smooth / very smooth, jump sensitivity, a manual value and a test jump. Any slider can follow a sensor; the colours can blend or step by a sensor; a jump can make a flash or throw the balls up.
- **Channels are made and reused behind the scenes.** A sensor with the same settings shares a channel; changing the scale of a channel that others read asks "everywhere or only here". Channels of wizard effects cannot be deleted; merging moves them.
- A pattern layer can be shown as a formula and copied to the Formulas tab (one way).
- New file `/data/wizard.json`; the other data files are not changed. The other tabs work as before.
- Checks: `python tests/test_layered.py`.

## 0.23.0
- **Particles tab (first version): balls that move and collide.** A formula colours every LED on its own, so it cannot make two objects bounce off each other; a particle effect remembers its balls and moves them frame by frame. Sliders for the number, size, speed, gravity, wind, bounciness and trail; what happens on a hit (nothing, a spark, the colours swap); the palette. A slider of speed, gravity, wind, bounciness or trail can follow a channel, and a jump of a channel can throw the balls up. Two effects come with it: "Billiard balls" and "Falling balls".
- A saved particle effect is in the effect list of the light (`live:<name>`) and starts with `api/live/play` like a formula scene. `live:random` does not pick particle effects yet.
- The tabs wrap on a narrow screen.
- Saved in `/data/particles.json`. A channel used by a particle effect cannot be deleted; merging channels moves the effect too.
- Checks: `python tests/test_particles.py`; `tests/particles_demo.py` tries the engine from a PC (a GIF, or a stream straight to a garland).

## 0.22.1
- **Fix: the Channels tab listed the signals as "[object HTMLDivElement]"** (the cards were handed to the page as an array). They are drawn as cards again, the entity field is wider and the usage line reads "used in N (scenes and effects)". Found by opening the tab on the real channels of the running add-on in a headless browser; the checks of 0.22.0 do not render the pages.

## 0.22.0
- **Channels: every signal of Home Assistant is set up once, on a new Channels tab.** A channel is an entity (and optionally an attribute), the value that maps to 0 and 1, the smoothing, the event threshold, the auto range and a default value. A formula input is now only a name (the variable of the code) and a reference to a channel (`{"name": "house", "channel": "<id>"}`); the code of the formulas is not touched. All of it moved over, no mixed form is left: the saved formulas, the shipped examples and the formulas behind the stored effects. Channels live in `/data/channels.json` (next to `settings.json`).
- **The first start moves your inputs by itself, once, after a backup:** `/data` is copied to `/data/backup-0.21-<date>/` (the scan dumps in `scans/` are not copied) before anything is changed; if the copy fails nothing is moved. Inputs with exactly the same settings share one channel (99 inputs of the 34 examples became 54 channels); inputs that differ in any setting stay separate. The key of "the same" is everything that changes a picture: entity, attribute, min, max, smooth, event threshold **and** auto, minimum span, "on" states and the default value (the examples use the same entity with different defaults, and merging those would change the frames). The channels get names made from the entity, you can rename them. The move is safe to repeat (an interrupted start finishes the next time without duplicates).
- **The Channels tab:** entity, attribute, min, max, smooth, event, default (and the auto range, the minimum span and the "on" states under "more") of each channel; "used in N scenes and effects" with the list; a **personal** mark for a channel that only one scene needs; rename; "Read now"; delete (only a channel nothing uses); **merge** two channels with a preview of which scenes and effects change and which settings differ. The editor of a formula has a channel picker per input ("Edit channel" / "+ new channel" lead to the tab); the charts and the live values use the settings of the channel.
- **A reference to a channel is expanded in one shared place (`channels.expand`) before the engine;** the engine, the language and the live loop know nothing about channels. A channel that is not bound, or whose entity is not available, gives its default value (a live scene eases back to it; before it kept the last value); a stored effect takes the default of the channel as it took the default of its own input.
- **`pace` and the theme palette are channels too** (system channels on the same tab): source random (as in 0.21.0, `live:random` picks them for every round), fixed, or Home Assistant (an entity mapped onto 0.6..1.6, or onto the list of the palettes; the value of the channel is used while it is not available). A fixed or Home Assistant theme is also used by a scene started by name and by the live preview.
- **History:** the charts, the replay of the editor and `POST api/ha/history` read the history of a channel through `hadata.history_points`, as the own input did before.
- **API:** `GET|POST api/channels`, `PUT|DELETE api/channels/<id>`, `POST api/channels/<id>/merge/preview` and `/merge`, `POST api/channels/adopt` (an example's inputs with real channels). `POST api/ha/read` and `api/ha/history` take `[{"name", "channel"}]`; `PUT api/formulas` takes inputs as references (an input with the settings written out is refused).
- Checks: `python tests/test_channels.py` (the 34 examples before and after the move: the same inputs and identical frames on a wall and a tree in three states, merging only of identical inputs, the backup, once, an interrupted move, usage / personal / merge / delete / rename, default values for an unbound or unavailable channel, the theme channels, taking an example twice, the history of a channel). The engine golden frames of 0.20.1 still match (`tests/test_golden.py`, 558 of 564 sequences identical to the byte as before). The test data directory is a temporary one now.

## 0.21.0
- **`live:random` picks scenes by shape again, and gives the whole round one theme.** A round is one request (or the garlands that ask within 2 minutes after each other): every garland gets a scene meant for its shape (a wall: "wall" or "any", a tree: "tree" or "any"; no more empty rounds because a scene is meant for one kind only), the same scene where the pools overlap, and **all the garlands of the round share one palette and one speed**. A scene that uses the theme is three times as likely as one that does not, the palette changes from round to round, a garland that joins a round takes its theme.
- **The theme in the language:** `palette("theme", v)` and `cpalette("theme", v)` (the palette of the round) and the variable `pace` (the speed multiplier of the round, 0.6 to 1.6 on a log scale; `tm = now * pace`, `<input>_phase * pace`). A scene started by name, a stored effect and the previews use the default theme (palette rainbow, pace 1). Themes are the built-in palettes except the three that start in near black (fire, lava, storm) and your own palettes. `pace` is a built-in name now: a parameter, an input or a variable of that name has to be renamed (the editor says so).
- **All 28 live examples take `pace`; 20 of them take the palette** (hues from `hsv` became `cpalette("theme", h)`, the fixed palettes of the stripes, strands and ribbons became the theme). Eight keep their own colours on purpose because the colours mean something (House: sky and fire; Signal towers, Zigbee mesh, Signal stars: red = weak to green = strong; Live twinkle and Live stars: warm / cool light; Frosted candy and Christmas spiral: their own colours) and only take `pace`. At `pace` 1 these eight draw exactly the picture of 0.20.1. The examples now say where they belong: **wall** for the ones built round a centre (Kaleidoscope, Mandala, Rings, Spiral, Tunnel, Heartbeat, Pulse rings, Zigbee mesh), **tree** for the nine that fill and wind round a cone ("round two" and the four wrapped candies), **any** for the rest.
- **Your saved formulas move to the new scenes once:** a saved formula that still has exactly the code of one of the examples as shipped before (same name) gets the new code (inputs, parameters, "Meant for" and mapping stay as you set them); an edited one is left alone. The old `formulas.json` is kept next to it as `formulas.json.bak-0.20`.
- The device card shows the palette and the pace of the running scene (`GET api/live/status` has `theme` and `round`).
- Checks: `python tests/test_theme.py` (pace and theme in the language, the eight pace-only scenes identical to 0.20.1 at pace 1, a round on shapes and its theme, the move of saved formulas). The engine golden frames (`tests/golden`) are taken from the examples of 0.20.1, now kept in `tests/golden/examples_0_20_1.json`, and still match.

## 0.20.1
- **The scalar formula engine is gone: every formula is computed with numpy, nothing falls back.** Since 0.17 a formula that numpy could not take quietly went to the old per-LED engine for good; now there is one engine (`app/vformula.py`) and the language is written for it. The editor reports the same mistakes with the same lines as before (a colour used as a number, a yes/no as the last line, unknown names and palettes, syntax errors).
  - **Fixed a hidden fallback:** a number or an array on the LEFT of a colour (`(x + 1.2) * palette("fire", u)`, also `+` and `-`) used to send the scene to the scalar engine (numpy tried to wrap the colour into an object array). The colour now handles it itself, so such formulas run on numpy.
  - **Two deliberate changes in the error behaviour:** a colour used as a condition (`1 if palette(...) else 0`) used to be silently "true" and is now an error with its line, like any other colour used as a number; a colour in a comparison says "a colour cannot be used here, only a number" instead of a Python message.
  - **Checked before the removal:** all 34 examples (6 stored, 28 live) and 60 awkward constructs (division by zero, negative powers, chained comparisons, `and`/`or`, every kind of noise, per-LED `tnoise`/`rise` cycles, colour arithmetic, `prev` over five frames), on a wall and a tree layout with three states of the inputs (idle, active, extreme): 558 of 564 frame sequences are identical to the scalar engine byte for byte, the other 6 differ by 2 steps of a colour channel at most (`prev()` with fixed coordinates; a different order of float additions). The reference frames are in `tests/golden/`, `python tests/test_golden.py` and `python tests/test_live.py` compare against them. No saved formulas of the user were available to the check: a formula that only worked through the scalar engine now reports an error with its line instead.
  - Removed: the per-LED functions, the "compute once per frame" splitting, the scalar `prev()`, the `engine` field of `GET api/live/status` and the engine name in the live status line of the UI. `numpy` is a hard requirement (it was already in `requirements.txt`).

## 0.20.0
- **Frames a second of a live scene is a setting** ("Live frames/s" in the device card of the Library tab, per garland, 2 to 25, default 12 again; 8 was too little). A running scene takes a new value at once. `POST api/live/play` without `fps` uses it (an explicit `fps` still wins).
- **`live:random` puts the same scene on all the garlands.** Before, a tree and a wall were drawn from separate groups and each picked its own scene at random, so they almost never matched. Now one scene is chosen among those that are allowed on every garland of the call ("any", or the matching shape). If the automation asks for the garlands one by one, a garland that asks within 2 minutes after another one switched joins that scene. Only when no scene fits all of them (e.g. the rest are "tree" only) each kind of garland gets its own. The scene is the same formula, so the palette is the same; the picture differs only by the mapping and the shape of the garland. Note: a stored effect (`random`) and a live scene are not synchronised with each other, and a stored `random` leaves a running live scene alone.

## 0.19.0
- **The far side of a tree is dimmer: the picture gets a body.** A garland set as a tree dims the LEDs on the far side (full brightness in front, "Back dimming" % at the back, smooth round the sides; 50% by default, set in the device card of the Library tab, 0 turns it off). It works for every effect, stored or live, in every mapping, and in the previews. A wall is not touched.
- **Fifteen live scenes in the manner of Candy stripes, Double helix, Twinkle, Slow stars, Glitter and Rain** (Formulas tab, "Start from an example", all of them have Home Assistant inputs, so they play live and can be saved into the live rotation): Live twinkle, Live stars, Live glitter, Live candy (stripes across the wind), Live rain, Live helix, and new: **Live triple helix**, **Live DNA ladder**, **Live ribbons**, **Live wavy candy**, **Live frosted candy**, and four that wind round a tree (mapping "wrapped around": **Live spiral candy**, **Live christmas spiral**, **Live rainbow spiral**, **Live twisted candy**; on a wall they are slanted stripes). The new ones light the whole tree: no part is dark.

## 0.18.1
- **The nine tree examples of 0.18.0 are removed** (they did not look good). The four mappings ("as on a wall", "from the tip", "cone surface", "wrapped around") stay.
- **Six live scenes in the manner of the stored effects that look good on the tree** (Formulas tab, "Start from an example"): every LED on its own like Twinkle, Slow stars and Glitter, or stripes / streaks / strands on the front view like Candy stripes, Rain and Double helix, nothing that turns round a centre, so they suit a wall and a tree alike. **Live twinkle** (the house power sets the speed and the share of blinking LEDs, the sun cools the colour by day, a jump of the load of Dima's PC makes a burst of blinks), **Live stars** (more stars the more power the house draws, a shooting star runs along the string of lights at each jump of the PC load), **Live glitter** (neon flashes: the download sets the speed, the upload the share of LEDs, a jump of the power flashes the whole tree), **Live candy** (candy stripes that lie across the wind and run with its speed, from the weather entity), **Live rain** (rain made of network traffic, lightning at a jump of the power), **Live helix** (a double helix: turns from the house power, spin from the PC load).
- **A formula says which garlands it is meant for** ("Meant for" in the formula editor: any garland, a wall / window, a tree). `live:random` (the evening automation) now picks a scene per kind of garland: a tree gets the scenes marked "tree" or "any", a wall those marked "wall" or "any"; a scene started by name plays on any garland.

## 0.18.0
- **Two more ways to put an effect on a tree** (the "On a tree" setting of every effect and formula, now four): "as on a wall" (the front view), "from the tip" (a round window with the tip in the centre), **"cone surface"** (the side of the cone rolled out flat into a fan of about 109 degrees for a tree 180 cm high and 115 cm wide: distances along the surface are kept, so a circle stays a circle and a diagonal stripe becomes a spiral round the tree; the seam is at the back) and **"wrapped around"** (a strip: u is the way round the trunk, v the height; an effect that repeats along x closes round the tree without a seam). The previews are drawn at the real positions of the LEDs, as before.
- **Nine examples made for a tree** (Formulas tab, "Start from an example"; every one says in which mapping it is meant to run and loops by itself, so it can be stored on the garland as well as played live): Tree spiral, Tree lighthouse, Tree baubles, Garland chase (runs along the string itself, so it does not depend on the scan), Star pulse (rings that leave the tip), Tree snow, Tree aurora, Tree sparkle, Tree climb.

## 0.17.22
- **Fix: the rings of the "from the tip" mapping were slanted.** Not a problem of the scan: the effects and formulas take the middle of the picture (`r`, `a`, `u`, `v`) from the bounding box of the LEDs, and the box of the LEDs laid on the tip disk is not centred on the tip (on the real 3D scan of the tree the box centre was 0.03 off in x and 0.014 in y), so the rings were circles around a point beside the tip and a stripe of equal distance cut the tree at a slant (the distance of a LED from the centre changed by 0.1 per unit of x at the same height). The layout of the tip mapping now carries its own frame (centre = the tip, the disk of radius 0.5 around it) that the formulas, the built-in effects and the masks use: on the real scan the distance from the centre now depends on the height only (the spread at the same height fell from 0.023 to 0).

## 0.17.21
- **Tree scan: the search for single LEDs takes about a quarter of the photos.** In the last scan (video, 19 patterns in 12 s) the search that follows photographed 214 single LEDs one by one (about 4 minutes) and found 9 of them: nearly all the LEDs the code did not read are on the far side of the tree and cannot be seen at all. Now the search goes through the short runs of missing LEDs first (up to 12 in a row: LEDs that were only too close together in the photo), a long run (the far side) only gets a probe at each of its two ends and the ends are followed inward while they show. It stops after 60 photos, or after 30 when fewer than 1 in 20 found a LED. On synthetic scans that look like the real one it found every LED that can be found (7 of 7, 19 of 19, 17 of 17) with 37 to 47 photos instead of 165 to 182.

## 0.17.20
- **Video scan: longer slots, a few thin patterns no longer end the video.** In the last scan the colour check passed and 15 of the 19 patterns were cut out well, but 4 patterns got a single frame (frames per pattern 1 1 2 3 3 2 2 3 1 2 3 3 3 1 2 3 3 2 2: the phone gives about 15 frames a second and the settled part of a 300 ms slot is only about 180 ms), and a recording with more than 2 such patterns was thrown away as a whole. The slot is now 400 ms (the settled part about 280 ms, so 3 to 5 frames), and up to 30% of the patterns may have too few frames: each of those gets one photo of its own after the recording instead of all of them being photographed one by one. A scan takes about 2 seconds longer in the video part.

## 0.17.19
- **Video scan: the check "does the recording show red and blue" no longer throws a good recording away.** The log of the last scan of the tree showed that the video itself worked (19 patterns cut out of 141 frames in 9 s, the garland's changes within 53 ms of each 300 ms slot, 8 flashes seen) and was rejected only by a check that the red photo has at least 1.5 times more red than blue and the blue photo the other way round. A video has paler colours than a photo (compressed colour, the clipped cores of the LEDs; the brightest pixels of the red photo were 229 / 162 / 173), so the absolute ratio failed. The check now compares the two photos with each other: red against blue has to be clearly higher in the red photo than in the blue one (at least 1.4 times). A recording that is shifted by a pattern still fails it (the two pictures look alike) and the note says the two numbers.

## 0.17.18
- **A garland can be set as a tree, and an effect can be put on it "from the tip".** In the device card of the Library tab choose the shape (wall / window or tree) and enter the real size (the width of the tree at its base and its height). Every effect and every formula has a new setting "On a tree": "as on a wall" (the front view of the tree, as before) or "from the tip" (the centre of the effect is the tip: rings that spread from the centre of a window run down from the top of the tree to its base, spirals and arms that turn around the centre turn around the trunk). A garland that is a wall ignores the setting. It works for stored effects, live scenes, the previews (drawn where the LEDs really are) and the formulas. Stripes and other effects that do not have a centre keep "as on a wall".
- How it is done: the LEDs of the tree are laid out on a round "window" whose centre is the tip (distance from the centre = distance from the tip along the cone, angle = angle around the trunk) and the effect is computed on that layout, so no effect had to be changed. The angle comes from x and z of a layout scanned from two sides (3D), or, for a one-sided scan, from where the LED stands across the tree: the LEDs that the camera saw are on the near half, the others (their numbers are saved with the scan) on the far half.

## 0.17.17
- **Video scan: the patterns are cut by a window learned from flashes, not by jumps of the picture.** The log of the real scan showed why the video never worked: the garland shows a new frame only about every 100 ms, so every change of a pattern appears 0 to 100 ms late and at a different moment each time; 12 segments were found for 19 patterns (the small changes between two code patterns got lost among the bigger ones). Now the recording starts with 8 flashes all on / all dark (about 2.4 s) whose changes are big and unmistakable; their times give the spread W of the garland's changes inside the 300 ms slot of the add-on's timer, and so the settled part of every slot (from W + 45 ms after the start of a slot to 25 ms before the next one). Only the frames of that part are averaged into the photo of the pattern. If W is too large (no settled part of at least 60 ms), or the flashes are not seen, the photos are taken one by one as before. A pattern with fewer than 2 frames is photographed again on its own (up to 10% of the patterns).
- The slot is 300 ms (was 240): the settled part is then 4 to 5 frames at 30 fps. A scan of 300 LEDs records for about 9 s (2.4 s of flashes + 18 patterns); photo by photo it takes 20 to 30 s.
- The checks of the recorded photos no longer compare with a fixed ratio of brightness: the all-on photo has to be a bit brighter than the dark one, the red and the blue photos show red and blue measured above the dark picture.
- Tested on the synthetic camera with the garland's display delay spread over 100 and 110 ms (uniformly random per change), a camera delay of 300 ms, a timer jitter of 15 ms, half-mixed frames, 20 fps with 10% dropped frames: the same result as photo by photo (293 of 300 LEDs, 3D error 0.023); at 20 fps with dropped frames some patterns have fewer than two frames and are photographed one by one. **Not yet tried with the real phone.**

## 0.17.16
- **Video scan: the note of a recording that does not end in time says why.** In the first real scans the video fell back to photos after "the recording did not end in time (7 of 19 patterns seen)" and the scan finished normally (270 LEDs by code + 41 one by one, the fall back of 0.17.15 works). Now the note has the number of frames and the time between them (a phone that gives only a few frames a second cannot be filmed), the thresholds, the times of the picture changes and, frame by frame, the size of the change as a share of the full light, to see whether the changes were missed or the frames did not come.

## 0.17.15
- **A scan no longer dies when the video recording does not work out.** Both video scans of the first real try failed: the recording ended with "more picture changes than patterns (20 segments for 19 patterns)", and the fall back to photos one by one was refused by the add-on with 409 because it was still playing the rest of the sequence, so the scan session closed with an error. Now a single pattern stops a sequence that is playing (the add-on), so the fall back works.
- **The recording is tolerant of a doubled change:** two changes of the picture closer than half a slot (120 ms) are one transition (a camera that adapts to the new light, a frame of the video encoder), the frames gathered since the first one are dropped and the pattern is taken from the frames after the second. Tried on the synthetic camera with half-mixed frames of 30, 60 and 100 ms after every change. **The cause of the extra change on the real phone is not known yet:** if the video still fails, the note now lists the times and sizes of all changes ("changes at 705ms:0.93 ..."; the size is a share of the full light, "s" = during the settling), send it.

## 0.17.14
- **Live scenes and formula effects are computed for all LEDs at once (numpy): about 10 times lighter.** A running live scene (600 LEDs, 12 frames a second) took about 25% of a core on the Home Assistant host; with the scene stopped the add-on idles at 0.2%. The formula engine (`app/vformula.py`) now writes the same checked formula out as a function on arrays: every position variable has one number per LED, conditions compute both sides and pick per LED, `prev()` blends the four nearest LEDs of the previous frame the same way as before. **The pictures are identical byte for byte** (checked on the 13 live scenes, the 6 stored examples, a formula with the awkward cases - division by zero, negative powers, chained comparisons, `and`/`or`, noise of every kind, palettes, `prev` over four frames - and the scalar engine as the reference).
  - Milliseconds per 600-LED frame on a desktop, before / after: Signal stars 20.7 / 1.2, Pulse rings 15.2 / 1.0, Spectrum 10.5 / 1.4, House 10.3 / 0.8, median 6.1 / 0.6; the heaviest scene at 8 frames a second is about 1% of a core there.
  - **It is only an acceleration with a safety net:** whatever does not fit (a colour used as a number, a function parameter that has to be one number but differs per LED, a yes/no as the last line, numpy missing) raises in the array code, the scene switches to the previous scalar engine for good, and that one also produces the error messages with the line of the formula.
  - The scalar engine got cheaper too: what is the same for every LED is computed once per frame, colour arithmetic without lambdas, noise with the hash written out, `hsv` without `colorsys` (about 2.5 times faster on its own).
  - **The default of a live scene is 8 frames a second instead of 12.**
  - New requirement: `numpy` (in `requirements.txt`; the image is rebuilt on update, a wheel for Alpine exists for amd64 and aarch64).
- **`tnoise` and `rise` take a number of cycles that differs per LED** (e.g. `tnoise(x, y, t, 1 + i % 3)`) on numpy too: it was the only valid construct that sent a formula back to the slow engine. Same pictures as the scalar engine.
- **The live scene status shows the engine** ("numpy" or "scalar") next to the frame time, so a formula that fell back is visible.
- A stream already stops when someone else changes the garland's mode (turned off from Home Assistant), nothing to do there.

## 0.17.13
- **Fast scan (video).** The add-on plays the patterns of the code by itself, one every 240 ms (`POST api/scan/sequence`), and the page films them: the 18 patterns of a 300-LED scan (all on, red, blue, the 13 code bits, dark, all on) take about 4.3 s instead of 13-18 s one photo at a time. A checkbox "Fast scan (video)" (on by default, remembered); it needs a locked exposure (with an exposure that adapts, the brightness would change from pattern to pattern); if it does not work out the photos are taken one by one by themselves, the result says which way it went ("filmed as a video" / "photo by photo").
  - **The slots are cut by the picture, not by a clock.** The timer of the add-on jitters and the garland and the camera are late by an unknown time, so a fixed time grid shifted the slots (a 60 ms jitter dropped a scan from 176 + 7 LEDs to 83 + 99 without any warning). Now a pattern change shows as a jump of the frame signature (colour sums of a coarse grid); the frame after the jump is skipped, the frames up to the next jump are averaged into the photo of the pattern. The size of a jump is measured against the full light of the garland and the noise of the still frames (real scans: a change between two code patterns is 0.05-0.17 of the full light, the noise of a still picture 0.001-0.03). The segments must be exactly the patterns that were sent.
  - **Checks:** the segments are counted; the photos are checked to look like their patterns (the all-on photo brighter than the dark one, the red photo red and the blue one blue; a recording that starts on a picture that is not dark would be shifted by one pattern); a pattern with fewer than 2 frames is taken again as one photo (up to 10%); the recording gives up quickly when nothing changes for three slots.
  - **Tested** on a synthetic camera with a dark of realistic noise: the timer of the add-on jittering by 8 ms and by 60 ms, a garland+camera delay of 140 ms and of 400 ms (more than a slot), 30 fps with 5% dropped frames, 20 fps with 15% dropped frames and 25 ms jitter (two thin slots were taken again as photos, the result was the same), both views of the tree scan in 3D (293 LEDs, error 0.023); a camera of 12 or 6 fps gives up with a clear note and the photos are taken one by one. On the real `scan.py` the frames of a played sequence come 100.0 ms apart. **Not tried with a real phone yet.**
  - **Limits:** the other patterns of the scan (finding the LEDs one by one, which is now the longest part of a scan) are still photographed one by one; the style "Colour bits" does not film (two of its patterns look alike), the default style "Hue" does; a shaking hand blurs the video frames (every frame has its own shift), use a tripod for it.
- The UDP frames of a scan are sent without the HTTP lock and the HTTP ping runs in a thread of its own (a slow ping used to delay a frame).

## 0.17.12
- **The exposure search stops on the plateau, not at its top.** The counted LEDs rise slowly all the way to very high exposures (in the last real scan 249, 275, 297, 316, 329 at exposures 109 to 553), but the last steps add few LEDs that the decoder cannot read by code (the halos run into each other, the glow of the wall floods it): 189 LEDs by code at an exposure of 553 and 663, 225 at 48, and the rest had to be found one by one (100 single-LED photos, minutes). The setting chosen is now the one nearest to the start whose count is within 7% of the best (for that scan 369 instead of 553).
- **What the last real scan (a 600-LED tree seen from one side) shows.** In the picture of the all-on photo there are 310 LED-like peaks; 282 of them (91%) are LEDs the scan found, 28 are not; the 289 LEDs found agree with the scan taken right before (exposure 48) to a median of 1.6 px after aligning the two photos, with none wrong. So the scan is as complete as one side allows: the other half of the 600 LEDs is on the far side of the tree and cannot be seen.

## 0.17.11
- **Fix: one or two LEDs of every written layout flew away from the tree (found at last).** In two real scans one LED (number 89 at x = 3.1) and then two (69 at x = 2.2, 320 at x = 5.6) stood several tree widths from the rest while their neighbours were fine. The cause is not in the scan: these are the LEDs where the string crosses the centre line, whose x is almost 0 (the neighbours of 69 are at -0.022 and +0.021, those of 320 at -0.025 and +0.024), and a number under 0.0001 is written by Python's JSON in the exponent form (`2.2e-05`), which the firmware of the garland reads without the exponent: 2.2. The mantissas of the three points (3.1, 2.2, 5.6) are exactly the wrong values. Every number that is written to the garland (a scan, a restore from a saved layout) is now cleaned: under 0.0001 it is written as 0.0. Checked on the real `scan.py` (numbers 2.2e-05, -5.6e-05, 3.1e-05 are sent as 0.0 or in the plain form, no `e-` in the data, also after a restore). Why the synthetic tests never showed it: they need a coordinate within 0.0001 of exactly zero. A saved layout that already has such points (from an earlier scan) comes back clean as well when restored.
- **A black camera picture no longer dims the LEDs.** When no LED is seen at all the exposure search used to go on in the dark direction (the LED level went down to 30, seen in the log); now it only tries brighter, and a scan that sees no LED at all stops with a clear message.
- **Video mode (unfinished, off by default).** The add-on can play a sequence of patterns by itself (`POST api/scan/sequence`, a pattern every 240 ms, tested on the real `scan.py`: the frames come 100.0 ms apart to within a few ms) and the page has a recorder for it; on a synthetic camera 18 patterns took 4.3 s instead of 13-18 s with the same result. But a timer that jitters by 60 ms shifted the slots without being noticed (83 + 99 LEDs instead of 175 + 7); the slot boundaries must come from the picture itself (a pattern change shows as a jump of the frame signature: 0.07 to 0.99 between consecutive patterns in real scans, noise 0.005). Not finished, so not used yet.

## 0.17.10
- **The room-light sweep of 0.17.9 is removed again, the answer is in: room light does not matter.** One press of the camera check ran the sofa lights (on the wall opposite the tree; the user saw them change) through 0, 10, ... 100% and counted the readable LEDs at the best exposure of each step: 325, 339, 327, 326, 336, 331, 331, 328, 334, 330, 329, with a colour distinctness of 0.47-0.56 throughout: no trend, only noise of about 2-3%; the exposure the search chose was the same at every step. With a manual exposure and the dark photo taken off, the light of the room does not reach the measurement. The option `scan_lights` stays in the configuration schema, unused, so that existing configurations keep working; it can be deleted from the add-on configuration.

## 0.17.9
- **Fix: the exposure search of 0.17.8 went too bright and counted the glow.** On the real scan the search climbed to an exposure of 663 (the readable-LED count rose 258, 278, 312, 367, 515, 517) while about 375 LEDs of the tree are in view: at that brightness the glow of the wall and of the branches breaks up into pieces of LED size and was counted as LEDs, and 49605 pixels of it flooded the decoder (only 190 LEDs by code, 119 more found one by one; 307 in all). The count now also demands that the light is a PEAK: at least 4 times the mean of the 45 x 45 pixels round it (the glow is smooth, an LED is not). Checked against the real scans (LEDs found by the scan -> count): 168 -> 101, 248 -> 233, 302 -> 300, 307 -> 303 (before: 101, 233, 292, 529), the JavaScript gives the same numbers as the analysis. So the count now rises to the plateau where the scan finds about 300 LEDs and stops there instead of running on.
- **What the real scans taught about the high exposure.** The scan at an exposure of 663 agrees with the scan at 48 taken right before it (same phone position) to a median of 1.8 px after aligning the two (90th percentile 4.6 px, 1-2% of the LEDs wrong), so the 71 additional LEDs it found are right; but fewer LEDs are read by code (190 against 225) and more by single-LED photos (119 against 23), which takes longer. The aim is therefore the lowest exposure on the plateau, not the highest.

## 0.17.8
- **The exposure search now aims at the number of LEDs the decoder can read.** With the live scene gone (0.17.7) the real scan at the exposure the 0.65 distinctness rule chose (48) found 248 LEDs, fewer than the 302 of the old scan, although the colours were better (distinctness 0.66 against 0.60): a camera that sees more LED light sees more of the dim LEDs (about 2.4 times more usable pixels in a code photo, 390 against 241 blobs above the same brightness). So the aim "red and blue clearly apart" was too cautious. What predicts the result is the number of LED-sized readable areas in the all-red and all-blue photo: connected areas of 4 to 400 pixels in which both photos are more than 15 above the dark photo, nothing is clipped, and red and blue differ by an angle of at least 0.3 (the halo of an LED counts, the clipped core does not have to, the glow of the wall forms a few huge areas that are not counted, LEDs that run into each other are lost). On the three real scans it went with the LEDs found: 101 -> 168, 233 -> 248, 292 -> 302 (the JavaScript version gives exactly the same numbers as the analysis, 40 ms per photo pair). The search climbs it like a hill (a step of x1.5 brighter, or darker, while the count grows by 4% or more), and a count only counts while the colours are still apart (distinctness 0.3 or more; red and blue washed out is a dead end, the search then goes darker until they are apart again). On a synthetic camera with washed-out bright pixels it ends on the same plateau from a start 0.1, 1, 8 and 40 times the right brightness.
- **The wait for the picture to calm down no longer gives up on noise**: a change counts only if it is more than 20 and more than a quarter of the pixel's value, and 8 pixels must change (the noise of a bright pixel is about 12 and made the wait run into its limit on almost every photo, 1.5 s each).
- **The result of the last camera check stays on the page** ("Last camera check: ...") instead of disappearing when a scan starts.

## 0.17.7
- **Fix: a live scene kept streaming to the garland during a scan.** The add-on keeps live scenes running on the garlands (Home Assistant changes the scene every 10-30 minutes; the log shows `live stream ... ended` at :00, :10, :30, :50) and starting a scan did not stop the one that was running: both sent frames to the garland at the same time (the scene 12 times a second, the scan about 7 times a second), the garland showed whatever came last, so the picture never calmed down (the wait for the picture hit its limit on every photo: 2 s per pattern instead of 0.7 s), red and blue ran into each other and the colours and brightness were unstable. This was so in every scan since 0.15.0 (the scan only stopped NEW live scenes and light commands from starting). The scan now stops a running live scene first, without restoring anything, and when it ends it puts back what was on the garland before that live scene (not the real-time mode the live scene had left, which would have kept the garland dark and waiting). Found because the user noticed that "some effect runs in parallel" during the camera check. Checked on the real `scan.py` with a fake device (the scene is stopped without restore, the movie from before it comes back).
- **Diagnostics for the camera set-up.** A real check ended at an exposure of 8.16 with red and blue hardly apart (distinctness 0.13) although 9.46 had given 0.85 a day before, and the add-on log shows about 2 s per pattern instead of 0.7 s (the wait for the picture to calm down hits its 1.5 s limit every time), so something in the camera picture does not hold still. Every step of the exposure search now writes one line into the add-on log (`page: tune: ...`: LED level, exposure, distinctness, clipped share, peak, usable pixels, the mean colour of the brightest 0.5% of the pixels in the red and in the blue photo, and how long the last wait was and whether it gave up), the check writes its result there too, and the three photos of the check (dark, red, blue) can be sent with "Send the photos of the last scan" like those of a scan. New API: `POST api/scan/note`.

## 0.17.6
- **Fix: the exposure search of 0.17.5 went far too bright.** It looked for the exposure with the most "usable" pixels, but those include the glow of the wall round the tree, which grows with the brightness and carries no code, so a real camera check ended at an exposure of 266 with red and blue washed out (distinctness 0.28). The search now works on what the decoder really needs, the colour: the **brightest setting whose red / blue distinctness is still 0.65 or more**. Real data points: distinctness 0.92 at an exposure of 2.66 (too dark: 168 of 600 LEDs found), 0.85 at 9.46, about 0.6 in the scan that found 302 LEDs, 0.28 at 266. If the distinctness is lower, darker steps (x0.6, x0.3 when the colours are completely gone) until it is not; if higher, brighter steps (x1.6) while it stays so, and one step too far is taken back; no step beyond a brightest channel of 250. Each step costs the red and the blue photo. On a synthetic camera with washed-out bright pixels it ends at the same kind of setting from a start 0.3 times and 30 times the right brightness.
- The codes that switch LEDs on and off ("Colour bits", "White") keep their own rule, the brightest channel of the all-on photo about 190-230 (blown-up blobs merge); they do not depend on red against blue.

## 0.17.5
- **A shaking phone is compensated.** Every photo of the scan is moved back onto the first all-on photo: the shift of a photo is found by correlating the light of its LEDs with the reference (coarse on a quarter-size picture, refined on a half-size one and with a parabola, about 0.1 px; translation only), then the photo is resampled. The single-LED photos afterwards are corrected with the latest shift. The scan only gives up when the phone moved by more than 15 px (it was 2 px). On the real photos of the 600-LED tree the estimate shows a smooth drift of about 0.5 px over the scan, as the old check said (0.6 px), now it is corrected. On synthetic scans with every photo moved randomly by 1.5 px the hue style failed without the compensation (fell back to white, 145 + 37 LEDs) and worked with it (176 + 7); at 3 px the scan used to be refused and now works. A tripod is still more exact (the mean position error grows from 0.26 px without shake to 0.47 px at 3 px of shake).
- **Fix: the exposure rule of 0.17.4 made scans worse, it is replaced.** 0.17.4 lowered the camera exposure until fewer than 5% of the lit pixels were clipped. But the cores of the LEDs are always clipped (a tiny, very bright point), so the rule kept lowering the exposure far too much: in a real scan the exposure went to 2.66 (a check had shown 9.46 as fine), the LED pixels were dim (a camera value of 20-40 of 255, where 8 bits no longer hold the colour), the brightest 0.1% of the picture was at 69 instead of 247, and only 168 of the LEDs were found instead of 302 of the scan before. What the decoder needs is many usable pixels: a camera value of 30 or more above the dark photo and not clipped. The halo round a clipped core carries the colour, so the clipped cores do not matter. The page now searches the exposure like the top of a hill (one step darker while that gives more usable pixels, otherwise back and one step brighter), and ignores the clipped share. On real photos the usable pixels of one code photo were 15970 in the good scan and 2438 in the bad one. On synthetic scans it comes to the same plateau from a start 20 times too dark and from one 20 times too bright. The warnings about "clipped" pixels are gone.
- **Tried and dropped: continuing the string beyond its ends.** For the LEDs before the first and after the last LED that was seen a continuation of the string in its last direction looked better on a smooth curve, but on the real photos (hiding the end of the seen part of the string and comparing with where the LEDs really were) it was worse than copying the nearest seen LED: 306 against 231 px at the end and 302 against 193 px at the start, since the string runs in zigzags across the tree; a mean of the nearest LEDs was no better in general either. Copying stays.
- **The LED profile of the garland is read** (`led_profile`, `bytes_per_led` of the device). Colour patterns need red and blue LEDs, so a garland that is not RGB (white / amber, red-blue-white) is scanned with white patterns and the page says so; "Camera check" says that it does not apply to such a garland.

## 0.17.4
- **The room-lights tuning of 0.17.3 is removed again** (the `scan_lights` option, the "Tune the room lights" checkbox and the lights API). In the real room the sofa lights stand on the wall opposite the tree and did not change what the camera sees: the check chose "off" and only added about 40 s. The option stays in the configuration schema, unused, so that an existing configuration keeps working; you can delete it from the add-on configuration.
Found by analysing the photos of a real scan (a 600-LED tree seen from one side, 720 x 1280, hue style, 0.17.2):
- **What the real photos show.** The tree fills the frame; about 375 LEDs are visible from one side (by blob area; 311 separate blobs), the scan found 302 of them (240 by code, 62 one by one): the rest of the 600 are on the far side and nobody can see them. Red and blue LEDs are clearly different in the photos, but 37% of the lit pixels had a clipped channel (the exposure of that scan was too high) and those pixels hardly tell red from blue (distinctness 0.33 against 0.73 for the others); the wall behind the tree glows red / blue with the LEDs (reflected light, below the detection threshold).
- **The colour measure was too pessimistic and is replaced.** "Separation" compared the red and blue channels of the red and the blue photo, but the decoder un-mixes the camera channels, so the crosstalk (a red LED lights the blue channel a bit) does not matter, only the angle between the red and the blue response of a pixel does. The page now reports that angle as "distinctness" (the decoder gives up below 0.22; real photos: 0.60 median) and the share of clipped lit pixels. A camera check that showed 0.49 on these photos was fine.
- **The exposure is lowered until fewer than 5% of the lit pixels are clipped** (it used to look only at the brightest pixel, which was at 229 of 255 while 12% of the LED pixels were already clipped and white).
- **Decoder thresholds tuned on the real photos** (detection threshold 0.2 -> 0.1 of the brightest, at least 2 pixels per LED instead of 3, up to 2 doubtful bits instead of 1, pixel brightness 0.3-2.5 of the calibration instead of 0.4-1.8): 258 LEDs by code instead of 240, all in the same place as before or confirmed by the one-by-one photos, none wrong, 4 new plausible ones; 16 fewer single-LED photos are needed. On the synthetic scans the results are the same or better.

## 0.17.3
- **A permanent list of the sent photos** in the Scan tab ("Photos of the last scans (download)", from `GET api/scan/dump`: id, time, size) with a zip link per scan, so that they can be saved at any time and from any browser (the Home Assistant app served the zip, status 200, but did not save it).
- **The camera exposure is turned DOWN instead of freezing the "blind" automatic one.** In a dark room the phone's automatic exposure turns itself up until the lit LEDs are blown out to white, and red and blue (the hue style) can no longer be told apart; the scan used to dim only the LEDs (down to 100 of 255) and then froze that exposure. Now the camera goes on manual and its exposure (time first, then ISO; or the exposure compensation where only that is offered) is lowered until the brightest channel of the all-on photo is about 190 of 255; where the browser does not allow it, the LEDs are dimmed instead, down to 30. White balance and focus are frozen as before and everything is given back after the scan.
- **Red against blue is measured and reported.** After the two colour photos the page tells how clearly the camera sees the difference (1 = perfect, a blown-out white LED gives about 0) and how many lit pixels are clipped, and says what to do ("move the phone farther away", "lower exposure", "move closer"). The number is also in the result.
- **New button "Camera check"**: sets the exposure and measures red against blue without a scan (the garland lights all red, then all blue), then tells whether the set-up is good. Do it first, in the dark, with the garland in view.
- **Tune the room lights for the scan** (new add-on option `scan_lights`, a list of light entities, for example `light.living_room_sofa_lights`). Before the scan (and in "Camera check") the page tries the lights off, at 3%, 10% and 25% and, if they can do white temperatures, a warm and a cool white at the best brightness; for each setting it sets the camera exposure and measures how clearly red and blue differ (separation, minus a price for clipped pixels and for light in the dark photo) and keeps the best. Off wins unless something else is clearly better (by 0.06 or more). The result is shown (and written to the add-on log: `page: Room lights: ...`). A checkbox "Tune the room lights" turns it off. The state the lights had (on/off, brightness, colour or temperature) is saved and written back when the scan session ends, also after a restart of the add-on; only the lights in `scan_lights` can be touched. New API: `GET api/scan/lights`, `POST api/scan/lights/set`, `POST api/scan/lights/restore`, `POST api/scan/note`. **Not verified on the real system**: that the add-on's Home Assistant access (`homeassistant_api`) is allowed to call `light.turn_on` / `light.turn_off`, and whether room light helps the scan at all (with a camera whose exposure the page controls it should not; with an iPhone it may).
- Tested on the synthetic camera: with exposure control the brightest channel went from 249 to 190 in four steps; without it the LED level went from 255 to 39; the other styles and scan types give the same results as before.

## 0.17.2
- **Restore a saved layout.** Every write of a scan saves the layout it replaces (`/data/layouts/<name>.backup-<time>.json`), but there was no way back. The Scan tab now lists them ("Saved layouts (restore)", the oldest one is the layout from before your first scan) with a "Restore this layout" button (`GET api/devices/<name>/layout/backups`, `POST api/scan/restore`). A restore saves the layout it replaces first, so it can be undone too. The backup holds x, y, z only: a layout with z other than 0 goes back as 3d, the others as 2d.
- **Stray LEDs are removed from the layout.** A real scan wrote a layout in which one LED (number 89 of 600) stood at x = 3.1 while all others were within -0.28..0.25, and its neighbours 88 and 90 were fine. The filters of the scan did not catch it and the cause is not known yet (the synthetic tests cannot reproduce it). Now the finished layout is checked as a whole string: a LED that stands far from BOTH neighbours (more than 8 typical steps) while the neighbours stand close to each other (less than 4 steps) is put halfway between them (the end LEDs are checked against their single neighbour), and the result says which LEDs were replaced. Checked on the layout read back from the garland (only LED 89 is found), on 200 clean random strings (nothing touched) and on 200 strings with a planted spike (all found).
- **A warning before writing a layout that is mostly guessed**: if 30% or more of the LEDs were not seen and are only estimated along the string (a tree seen from one side), the confirmation says so.
- **Download the photos of a scan as one zip** (`GET api/scan/dump/<scan id>.zip`, and a link in the Scan tab after "Send the photos"). The photos that were already sent stay on the add-on (the last 4 scans are kept, also across updates): the ids are listed by `GET api/scan/dump`.

## 0.17.1
- **Fix: every scan failed at the first colour pattern** (`POST api/scan/pattern` answered 409, the page said "unknown pattern 'rgb'"). The `rgb` pattern (colour frames: the hue style, the colour-bit style and the red / green / blue light test) was added in 0.16.0 on the page and in the API model, but its branch in `scan.py` was never saved. The white style and the single-LED checks were not affected. Tested now against the real `scan.py` with a fake device: the bytes sent for dark, all, bit, leds and rgb patterns, refusal of a bad rgb request, and the time one pattern call takes (0.07 s).

## 0.17.0
Read in detail how the Twinkly app does the same job (parity table, colour classes, per-pixel decoding, step timing) and took the ideas that were better than ours:
- **Hue-coded patterns, LEDs always lit (the new default).** In every code photo every LED is lit, red for a 0 and blue for a 1. Nothing is switched off, so no brightness threshold is needed and a LED is visible in every photo; the colour decides. Two reference photos (all red, all blue) give every pixel its response to the two colours and a code photo is un-mixed with it. The previous styles stay selectable ("Patterns" in the Scan tab): *Colour bits* (red, green, blue on / off, three bits per photo, fewest photos) and *White on / off*. If the chosen style is not read the scan repeats itself with white by itself.
- **Pixel-by-pixel decoding** (hue style). Every pixel collects its bits over all photos; pixels that show a mixture of two LEDs, or are too dark or too bright, are dropped; the check bits correct one doubtful bit; a pixel then votes for the LED whose code it carries and a LED is where its pixels are (brightness-weighted centre of the pixels near their median). Merged blobs no longer matter: the pixels at the centre of each LED still carry its own code. Synthetic tree, 1000 LEDs: 485 LEDs recognised by code (colour-bit and white styles: 287) and the mean position error 0.15 px (the other styles put some LEDs on a wrong place: 11 px); 600 LEDs: 315 against 235. The price: 13 code photos instead of 5, so a scan takes more photos than the colour-bit style, but fewer single-LED checks.
- **Faster steps.** The add-on sends a new frame at once (it used to wait for the next tick of the 0.15 s stream) and answers when it is out; the page no longer waits a fixed 0.6 s but until the live picture stops changing (at least 0.15 s), which also waits out an automatic exposure that is still adapting. Single-LED checks wait 0.12 s plus that. Expected: about 0.5 s per photo instead of about 1.1 s (an estimate, not measured on a phone).
- **Camera locking is reported and undone.** The page freezes exposure (time, ISO), white balance (temperature) and focus at their current values where the camera offers it, tells in the result what could and could not be locked, and gives the automatics back after the scan.
- Not done on purpose: compensation of a shaking phone (a tripod is still needed) and the firmware's own "mapping" mode (OPENLOOP) that plays the sequence by itself; the latter needs to be tried on a real garland first.

## 0.16.0
Three ideas taken from how the Twinkly app maps a garland (studied from the outside: the standard techniques, no code or data of theirs):
- **Colour code frames (faster scan).** Red, green and blue of every LED are three independent lamps, so one photo carries three bits of the code (and of the check bits). A 300-LED scan needs 5 code photos instead of 13. Three extra photos (all LEDs red, then green, then blue) give every blob its own 3x3 response matrix of the camera; a code photo is then un-mixed with it, which takes care of the crosstalk between the camera's channels, of the white balance and of a different order of the LED colours. A blob whose colours cannot be told apart (saturated) counts as doubtful. If too few LEDs are recognised the scan repeats itself with white patterns by itself. The checkbox "Colour patterns (faster)" in the Scan tab turns it off. The camera's white balance is locked together with the exposure, where the phone allows it. In a synthetic scan (300 LEDs) the colour scan found the same LEDs as the white one with 12 photos instead of 17 per view; the saving is smaller than a third because of the three calibration photos.
- **Catmull-Rom instead of a straight line** for the LEDs nobody saw: a curve through the known LEDs on both sides (knots = LED numbers, so uneven neighbours are fine; it may leave the straight line by at most 0.4 of the gap). On a winding string with gaps of 9 LEDs the mean error went from 2.9 px to 0.3 px.
- **Tree, front and back (3D)**, a new scan type: two views, the phone is moved to the opposite side after the first one (or the tree is turned by 180 degrees). The back view is mirrored and moved onto the front one with the LEDs both views saw (least squares, bad matches thrown out; with fewer than 6 of them the outlines are laid over each other and the result says so). The tree is taken as a cone: for every height the half width is measured, a LED seen from the front gets z = +sqrt(R^2 - x^2), from the back -sqrt(...). A LED nobody saw is put on a spiral between its neighbours (height by the curve, angle along the shorter arc). The result is written to the garland as a **3d** layout; the add-on itself still draws with x and y only (the front projection). Synthetic tree, 300 LEDs: mean 3D error 0.023 of a cone radius of 0.55, the front/back side of every recognised LED right.
- The photos sent for analysis are now colour PNGs for the colour frames, named `f0..`, `cal*`, and `v1_...` for the second view.
- **Not verified on a real device:** a 3d layout written to the garland (the 2d one is known to work), and the whole colour scan with a real phone camera.

## 0.15.2
- **Check frames in the scan** (a Hamming code over the bits of the Gray code): 4 more photos per scan (14 code frames for 600 LEDs instead of 10). Every LED gets its code checked: one wrongly read bit (a merged blob, a flicker, a reflection) is corrected, anything worse is rejected instead of ending up at a wrong place. In a synthetic scan with 3% of the bits read wrongly the number of wrongly placed LEDs went from 32 to 0 and the number of correctly found ones from 340 to 547 of 600.
- **Outlier filter**: after decoding and before the layout is built, a LED is dropped when its distance per index to both its previous and its next known neighbour is more than 5 times the typical step (the median distance between LEDs with consecutive numbers). Repeated until nothing more is dropped. In synthetic tests 83-96% of misplaced LEDs were caught with 1-4 good ones lost. The result shows the number of LEDs dropped, corrected and rejected by the check.

## 0.15.1
- **One garland for every preview.** A "Preview on" selector in the page header (remembered in the browser) sets the garland whose LED layout all pictures are drawn on: the library thumbnails, the effect editor, the formula previews (also live and replay; "Play live on the garland" plays on it) and the Scan tab. The separate selector of the effect editor is gone.
- **Scan photos can be sent for analysis.** After a scan (also a failed one) the Scan tab has a button that uploads its photos (lossless grey PNGs) and a small result file to the add-on (`api/scan/dump`, the last 4 scans are kept), so a scan that went wrong can be examined offline.

## 0.15.0
- **Scan types** (Scan tab, remembered per garland): *Flat wall or window* (as before: every LED is found, by code and then one by one), *Tree, one side (profile)* and a placeholder for *Tree, several sides* (planned, not selectable yet).
- **Tree, one side**: only the LEDs facing the camera can be seen, so 5% recognised by code is enough to go on (the flat scan needs 50%). The runs of LEDs that code did not recognise are probed along the string with a stride of 3: a run that shows nothing is the far side and is skipped, a run that shows LEDs is searched fully (this finds the LEDs that were merged in the photo). The LEDs that stay hidden are estimated along the string, a long hidden run between two far-apart visible ends is drawn as an arc round the back of the tree. The search area for single LEDs is stretched upwards, the search takes up to 400 photos (about 5 minutes) and can be cancelled. With a synthetic tree (600 LEDs on a helix, far side hidden) the mean position error of all LEDs was 1.6 px of a 430 px high tree.
- **A scan owns the garland**: while it runs, `api/play`, `api/live/play`, the periodic ensure and light commands from Home Assistant leave that device alone (`api/play` answers 409) instead of switching it under the camera.
- Fixed a stray `null` printed at the bottom of the Scan tab.

## 0.14.1
- **Fix: two garlands could not stream at the same time** (a position scan of one garland while a live scene played on the other failed with `Address in use`). The xled library binds its UDP socket to local port 7777, so only one client per process could send real-time frames. The add-on now uses a send-only socket without a fixed local port. This also removes a rare failure after the clients were recreated following a connection error.

## 0.14.0
- Three new live examples built on the signal quality of the radios in the house (Wi-Fi and Bluetooth in dBm, Zigbee link quality): **Signal towers live** (eight towers, height and colour follow the quality, weak ones flicker, strong ones send radio rings), **Zigbee mesh live** (five radiators as wave sources, waves interfere and mix colours) and **Signal stars live** (a night sky, strong signal is a big steady blue-white star, weak is a small flickering red one). The ranges are fixed (not auto), so the picture means something.

## 0.13.0
- **Watch and try the inputs** (Formulas tab, under the inputs table): a chart per input with the last 30 minutes of the sensor in its own units, the range that becomes 0..1 (your "→ 0" / "→ 1" or the auto range) as a shaded band, the value now as a dot, parts beyond the range in red and the events that would fire (your "event" threshold) as orange lines. Changing a number above redraws the chart at once.
- **By hand**: a slider and an event button per input. The preview starts by itself and the formula gets your value instead of the sensor (smoothing and events work as usual), so you see what each input does.
- **Replay the last 24 h**: plays the history of the inputs back fast (24 h in 45 s to 6 min, looping, with a clock) to see how a scene looks through a whole day. Inputs with an attribute have no history and keep their default.
- New API: `POST api/ha/history`, `POST api/live/preview/<id>/manual`, `replay` in `api/live/preview/start`.

## 0.12.0
- **Garlands as Home Assistant lights (MQTT discovery).** Set `mqtt_host`, `mqtt_port`, `mqtt_user`, `mqtt_password` in the add-on options (the user and password can be `!secret` references) and every configured device appears in Home Assistant as a `light` named after the device (`light.<device name>`, e.g. `light.balcony`): on/off, brightness, and an effect list made of the library effects, `random`, `live:random` and `live:<scene>`. Diagnostic sensors: live scene, fps, slowest ping, re-logins. Availability follows the add-on and the device. Without `mqtt_host` nothing changes.
- The add-on becomes the only client of the garlands, so the Home Assistant Twinkly integration can be removed (two clients fight for the device's single login token).

## 0.11.2
Smoother live scenes (a freeze / jerk every ~30 s and at every scene change was seen on the garland):
- **The token ping runs in its own thread, every 0.25 s** (was once a second inside the frame loop, blocking it). The device keeps one login token and the Home Assistant Twinkly integration logs in about every 30 s, which kills ours: the device ignores the frames until the ping notices (HTTP 401) and logs in again. The frame loop never waits for HTTP any more, and the freeze after a foreign login is about four times shorter. Status shows `ping_ms` / `ping_max_ms`.
- **Scene changes are handed over**: the next scene is built while the old one still plays, then the stream continues in real-time mode with no visit to the stored movie in between (there was a flash of the stored effect and a pause every time the automation switched scenes).
- A mode change by someone else is noticed within a ping (0.25 s).

## 0.11.1
- **Watchdog**: the add-on declares a health URL (`/api/health`, no calls to Home Assistant or the garlands) so the Supervisor can restart it when it hangs or dies. The Supervisor switch "Watchdog" has to be on (it is set through the Supervisor API after the update); at start the add-on switches a device left in real-time mode back to movie mode.
- **`live:random`**: plays one of the saved formulas that have inputs (live scenes), preferring another one than the current; a `live:<name>` that already plays on the device is kept instead of being restarted (so a periodic automation call does not restart the stream); the Formulas tab passes `restart: true` after you edit and press play. `POST api/live/play` got the `restart` flag.
- **Contrast and colours inside one picture**: Kaleidoscope (stained glass), Rings, Spiral, Mandala, Tunnel, Heartbeat, Comets and Pulse rings now give every region (a ring, an arm of the spiral, a piece of the kaleidoscope, a beat, a comet lane) its own hue far away from its neighbours (steps of ~137 degrees on the colour wheel, complementary colours in the Mandala), with dark seams between them, instead of one smooth gradient.
- **Live scenes were being muted by the anti-strobe limit** (330 per second per channel: a full swing took 0.77 s, so heart-beats and event flashes blurred into grey). It is now 900 per second (about 0.3 s for a full swing): fast flashes read clearly, a full-strength strobe above ~2 Hz is still impossible.
- Formula size limit raised (4000 characters, 900 operations) for the longer scenes.

## 0.11.0
Livelier live scenes. The sensors were not static (house power 324-2252 W changed every ~14 s, a PC's GPU 0-75 %, the network 0-58 Mbit/s): the old examples mapped them to too narrow ranges, smoothed them for seconds and used them for slow things.
- **Auto range** per input: the last 30 minutes of the sensor (fetched from the Home Assistant history at the start) are mapped to 0..1, so every sensor uses its whole range. Smoothing can be 0.3-0.5 s for fast signals; polling is now once a second.
- **Events**: every input also gives `<input>_kick` (1 at the moment of a jump, fading in ~1.5 s), `_age` (seconds since the last jump), `_count` (number of jumps, a seed for random places), `_dir` (+1 / -1) and `_delta` (speed of change). The jump size is set per input. One jump fires exactly one event.
- **New scenes**: "Spectrum live" (eight bars = CPU / power / GPU of the two PCs, network down and up, house power, falling caps), "Pulse rings live" (a ring is born at a random place at every jump of five signals), "Network comets live" (comets fall with the download and rise with the upload), "Heartbeat live" (the pulse follows the CPU load of both PCs). The old examples were retuned to fast signals and faster motion.
- The inputs table has an "auto" checkbox and an "event" threshold; the value chips show a lightning mark and the event count.
- Hardening: a formula function is now compiled from ordinary source text produced from the checked tree (instead of a hand-assembled AST); error messages keep the line the user wrote.

## 0.10.0
- **Live scenes on the garland.** A saved formula can be streamed to a garland in real-time mode (UDP, about 10-12 frames per second; a frame costs about 1 ms on a PC): button "Play live on the garland" in the Formulas tab, `POST api/live/play {scene, devices}`, or through the existing `rest_command` with `effect: "live:<formula name>"`. The scene follows Home Assistant values (smoothed, with the running phase) and never loops, so there is no seam.
- **Stopping and restoring.** "Stop", any explicit `play` of a stored effect or a Sync stops the stream and puts the garland back the way it was (the same stored movie, or off). The automation's `effect: "random"` does NOT cut a live scene short (answers `kept`). If somebody else changes the device mode (Home Assistant turns the light off, the phone app), the stream ends at once without fighting back; if the device stops answering or the formula fails, it ends and restores.
- **Crash safety.** A device left in real-time mode by a dead add-on (it freezes on the last frame) is switched back to movie mode when the add-on starts; the automation's next `random` restores it too.
- The device card shows the running live scene (fps, uptime, frame cost, token re-logins) with a Stop button; the Formulas tab shows a calm note instead of the seam warning for live-style formulas.
- Measured on the real garland: 10.6 fps for 70 s, about 2 token re-logins per minute (the Home Assistant Twinkly integration polling).

## 0.9.1
- **Geometry in formulas** (music-visualiser style): new helpers `rotx`/`roty` (rotation), `mirror` (fold an angle into n mirrored segments: kaleidoscope), `wrap` (tiling), `sat`; with `r` and `a` (distance and angle from the centre) rings, spirals, kaleidoscopes and mandalas are a few lines.
- **`<input>_phase`**: every input also gives its running total over time, so a speed that follows data (rotation, expansion) never jumps when the value changes.
- **Feedback with `prev(x, y)`** (the colour of the previous frame, interpolated between the LEDs): trails, zooming tunnels, fading, as in MilkDrop. Live scenes use the real previous frame; stored effects run one warm-up loop first.
- Five new examples bound to Home Assistant data: "Rings live" (more rings with house power, drift with wind, colours with the sun), "Kaleidoscope live", "Spiral live", "Tunnel live" (feedback), "Mandala live" (two flowers turning with the two work PCs).
- Fix: a crash risk in the interpreter (copying compiled functions for `prev` shared code between two global scopes); `prev` is now an ordinary argument.

## 0.9.0
- **Inputs from Home Assistant in formulas.** A formula can bind variables to entities (or their attributes): the value is mapped to 0..1 with a min/max range and smoothed over a chosen number of seconds. Table "Inputs from Home Assistant" in the Formulas tab with entity suggestions, the current raw and mapped value next to each input, and a new variable `now` (seconds since the start).
- **Live preview** in the browser: the server computes frames from the current Home Assistant values (about 8 per second), so you see the formula follow real data. Frame cost is about 10 ms for 600 LEDs.
- Live scenes limit how fast any colour channel can change (no strobing even if a formula asks for it) and keep the last value of an input that becomes unavailable.
- New example "House live": sky follows the sun, clouds follow cloud cover and wind, a warm glow rises with the radiator valve, the left/right half twinkle with the load of two PCs, the whole picture warms up with the power draw of the house.
- The add-on now asks for `homeassistant_api` (reads states through the Supervisor, no long-lived token). Stored effects use the default value of an input, so they stay deterministic.
- Streaming a live scene to the garland (real-time mode) is the next step.

## 0.8.0
- **Formula effects** (new tab "Formulas"): write the colour of every LED as a few lines of maths in `x`, `y`, loop time `t`, your own sliders, noise and palettes; live preview on the real layout, error messages with line numbers, a check that the loop is seamless, 6 examples. Saved formulas become generators ("<name> (formula)") usable in layers like the built-in ones. The language is a small safe subset (parsed with `ast`, whitelisted nodes only: no attributes, indexing, loops, imports or strings except palette names) with limits on size and render time.
- Fix: the flame texture drifted **down** (since 0.2.0); it now rises. Meteors flew up-left; they now fall along their direction with the tail behind.

## 0.7.2
- Scan is much more robust against clutter outside the garland: two "off" and two "on" photos (only what is the same in both counts, so flickering lights and passing cars drop out), single-LED search limited to the area where LEDs were found and away from unstable pixels, phone-motion check with a clear message, and a stop with an explanation instead of a "successful" garbage result when fewer than half of the LEDs are recognised.
- Tested on a synthetic camera with 8 street lights (2 flickering): 0 wrong LEDs with a steady phone (use a tripod), error under 0.5 px.

## 0.7.1
- Scan: the LED brightness calibration no longer dims the LEDs towards invisibility when a phone camera is dazzled (it went 170 -> 85 -> 42 -> 21, so single LEDs could not be seen by eye). The floor is 100 of 255, single LEDs are lit at 200+, and the status line shows the brightness used.
- Scan: new "Light test" button lights the garland step by step (everything, code pattern, single LEDs) so you can check by eye that scanning works, without the camera.

## 0.7.0
- Sync no longer wipes the device: stale effects are deleted one by one (`DELETE movies/<id>` works on this firmware, also while playing) and only the missing ones are uploaded. No blackout, much faster, a device that is off stays off.
- The playing effect stays selected after deletions (the device stores the current movie as an index that shifts).
- Capacity check includes the per-movie overhead (about 4 frames) and runs before anything is deleted; a full device (HTTP 406) gives a clear message instead of a half-finished sync. Frame budget in the library is more accurate.
- Fallback: if a single delete is refused, the old wipe-and-rebuild path is used (and it puts the previous mode back).

## 0.6.2
- Fix HTTP 401 / "verify failed" storms in the log and occasional 502 on play: the device keeps a single login token, and parallel requests (status polling, play, scan) each logged in again and invalidated one another. Now there is one shared client per device and all calls to a device are serialised.
- Status is cached for 10 s, built from fewer requests, the library polls every 45 s instead of 20 s, and the Refresh button forces a fresh read.

## 0.6.1
- Round shapes: effects are now drawn on the real proportions of the lit area. Twinkly stores a scan stretched to a 2:1 box, so circles became ovals on the wall. Enter the real width x height of the area in the device card ("Real size of the lit area"); preview and thumbnails use the same proportions.
- Generators no longer assume x in -1..1 (columns of snow/rain/bars, checker cells, storm flashes follow the real extent).
- Flame: new look with tongues of flame (contrast and fade-with-height parameters, taller and more varied by default).
- The library no longer redraws while you type in a field.

## 0.6.0
- LED position scan (tab "Scan"): the phone camera watches while the garland shows patterns in real-time mode
  (dark, all on, 10 Gray-code bit patterns), the browser finds every LED, decodes its index, checks doubtful ones
  one by one and estimates hidden ones from their neighbours on the string. The result can be rotated, mirrored and
  scaled, previewed next to the current layout and written to the device (the old layout is backed up first).
- The scan needs the camera, so Home Assistant must be opened through an https address.
- While a scan runs, play/ensure for that device are refused; playback is restored afterwards.

## 0.5.1
- Library thumbnails are still frames and animate only while hovered (tap on touch screens), which removes the lag with many effects.

## 0.5.0
- New web UI: library of live animated thumbnails with per-device status (what plays, what is stored, frame budget, sync state), a step-by-step editor with automatic preview, and a palette editor.
- Effects are made of 1-4 layers with palette, mix mode (normal/add/screen/multiply/max), opacity and an x/y/radial mask.
- Colour palettes (13 built-in, custom ones editable). Existing generators now take a palette instead of fixed hues, so they are re-uploaded once.
- Per effect: "on the garland" (stored on devices) and "in rotation" (picked by `effect: random`, with a weight 1-5).
- 14 new generators: clouds, stars, storm, ocean, rain, bars, scanner, lavalamp, glitter, helix, checker, confetti, radar, pulse. New ones start in the library only (not on the garland) to save device frames.
- API: `GET /api/status`, `GET /api/gallery`, `GET|PUT /api/palettes`; `POST /api/preview` takes a whole effect.

## 0.4.0
- 11 new abstract generators: twinkle, wave, aurora, snowfall, plasma, meteors, ripple, candy, fireflies, breathe, pinwheel. All loop seamlessly.
- Each generator gets one default saved effect the first time it is seen (a deleted effect is not brought back).
- Rendered frames are cached, so repeated play/ensure calls are cheap.

## 0.3.1
- Fix ensure: the firmware only deletes movies while the LEDs are off (code 1102 otherwise), so the mode is switched to `off` first and the result is verified.
- Fix ensure on a device with no stored movies (empty `movies/current` answer).
- `play` no longer restarts an effect that is already playing.

## 0.3.0
- `POST api/play` accepts `effect: "random"` (one key common to all target devices) and returns 502 when nothing could be played.

## 0.2.0
- Effect generator `flame` (seamless loop, parametric) and the effect editor with browser preview on the real LED layout.
- Ensure/reconcile layer: content-hashed movie ids, plan (dry run), rebuild on drift, optional periodic auto-ensure.
- `POST api/play` resolves an effect key to the right movie per device.

## 0.1.0
- Scaffold: ingress web page listing configured devices, firmware and stored movies.
