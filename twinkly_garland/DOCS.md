# Twinkly Garland

Local control of Twinkly Gen2 light strings through the device HTTP API (no cloud).
The add-on computes every frame itself and streams it to the garland in real-time mode; nothing is stored on the devices.

## Options

- `devices`: list of `name` + `host` (IP or hostname) of each garland.
- `mqtt_host`, `mqtt_port`, `mqtt_user`, `mqtt_password`: MQTT broker used to show the garlands in Home Assistant.
  Empty `mqtt_host` = no Home Assistant entities.

Open the web UI from the "Garland" sidebar entry (ingress).

## Library

The **?** next to a setting explains it with an example (a click, so also on a phone). The switch in the header changes
the language of the page (English or Russian); effect names stay as they are.

The start tab (effects sorted as saved, by name or by base pattern) shows the effects as live previews drawn on the LED layout of the garland picked in "Preview on": play, edit,
delete, and the names of the garlands an effect is playing on. **Create effect** opens the editor **from scratch** or from
an **existing** effect (an unsaved copy). Every effect is in `random` on the garlands it is meant for. The editor builds an
effect from 1 to 4 layers without writing code (`app/layered.py`; every pattern is a formula of the small engine in
`app/formula.py`): **Colours** (a palette or own colours; fixed, blended or
stepped by a sensor), **Pattern** (formulas: Stripes, Rings, Spiral, Flame, Twinkle, Colour wave, Plasma, Drifting clouds,
Ocean waves, Ripples, Candy stripes, Pinwheel, Slow stars, Glitter, Breathing colours, Thunderstorm, Rain,
Scanner, Double helix, Checkerboard, Radar sweep, Heartbeat, Kaleidoscope, Mandala, Tunnel, Noise, Logistic map; particles: Balls, Snow,
Fireworks, Meteors, Fireflies, Confetti; simulations: Rain on water, Lava lamp, Real fire, Aurora; `app/sims.py`; and
**Readings**, up to 8 sensors, each with its own place and colour, as stars or wave sources; `app/readings.py`), **Sparks**, separate lights (`app/sparks.py`, `app/swarm.py`, `app/nature.py`): coming and going, filling up, stars at dusk, rain drops, or moving and reacting (runners in lanes, pushing apart, colliding, chain reaction, flock), or scenes after nature (wind in leaves, coals, drops on water, sunflower), born
anywhere, never side by side, in flocks, round a moving height or after the pattern of the layer below, each with its own life,
in new sets or by own clocks; a Sparks layer starts mixed "on top"), **Tune**
(sliders, opacity, base brightness (the layer as an even base of all LEDs), mixing ("on top": lit LEDs replace the base) and mask of every layer) and **Sensors** (what follows a sensor, what a jump does: one action for the whole effect, and for every sensor its own
ring at a random place, flash, burst of blinks or shooting star along the wire in its colour, a brighter picture or a push of a slider, `app/jumps.py`; up to 8 sensors can
be only for a jump). Every pattern layer has a "Colour shift" slider that turns its hues. Candy stripes can also wave and run three colours in turn, Double helix can have three strands, rungs and a background glow; Mandala has its own speed and brightness for the inner flower and a flower size (push it for flowers that breathe on a jump); Readings can take their colour from the value, flicker when weak and show small sharp stars; Spiral can give every arm its own colour, Heartbeat every beat; Candy stripes and Colour wave can be wound round a tree without a seam ("Times round the tree", with "wrapped"). Every slider
has a sensor button: pick the entity, set one scale in real units or "follow the last 30 minutes"; the settings belong to
that slider of that effect. For a garland set as a tree (Garlands tab) every layer has its own choice
in Tune of how it lies on the tree (front view, from the tip, around the cone, wrapped); what a sensor jump adds and the dimmer
back go by where the LEDs really hang. "Meant for" (any / wall / tree) is under the preview. Saved in
`/data/wizard.json`. Every kind of layer except Readings is also saved once as a ready effect under its title (no sensors; delete the ones
you do not want).

**Ready two-layer effects** (`app/ready.py`): a calm base that lights every LED and a bright top, each following a sensor:
12 mixes (Neon snow, Glowing embers, Golden ratio, Interference, Fireflies in step, RGB dice, Pendulums, Northern lights,
Galaxy, Chaos, Salute, Candy frost) and 11 scenes of sparks (Flocks of light, Travelling bell, Runners, Keep apart, Chain
reaction, Stars at dusk, Drizzle, Wind in leaves, Coals in the wind, Still water, Sunflower). They are bound to the sensors
of the author's home (power, temperatures, Wi-Fi, weather, sun and others); elsewhere pick your own in the editor, or an
effect plays with the middle of its range. Each is added once: a deleted one does not come back, and they join `random`.
12 more are denser and sharper (Neon static, Crackling hearth, Champagne, Crests, Summer meadow, Colour storm, Rainbow
swing, Polar curtain, Whirlpool, Order and chaos, Shockwaves, Peppermint), built from one to three layers.

**`random`** gives every garland an effect meant for its shape ("Meant for": any / wall / tree), another one than it shows
now; garlands share an effect where that allows it, and one that asks within 2 minutes after another one joins its effect. Calling
it again is safe: the effect that is already chosen is not restarted.

**Next effect** (top of the page) starts a new random round on every garland that is playing, with other effects than the ones shown.

## Garlands

The device cards: online and mode, the running live effect with a live picture of the frames being sent (on the LEDs as they
hang), **Edit this effect**, its Stop button, live frames a second, shape (wall / tree),
back dimming and the real size of the lit area.

## Playing an effect

The add-on computes the frames from the current values of the sensors and streams them to the garland in real-time mode. Start
one with "Play" in the Library, `POST api/live/play {"scene": "<effect name>"}` or, through the existing `rest_command`,
`effect: "live:<name>"` / `"random"`.

- It never loops (no seam), the sensors are smoothed and every colour channel is limited in how fast it may change (no strobing).
- **Stop:** the Stop button or `POST api/live/stop`. The garland returns to what it was doing before (usually off).
- If somebody else changes the mode of the device (Home Assistant turns the light off, the phone app), the stream ends at once.
- The device keeps ONE login token and the Home Assistant Twinkly integration logs in about every 30 s, so a live stream sees a re-login
  every half minute or so (shown in the device card). The stream recovers on its next HTTP ping; if it is visible as a hiccup, switch off
  polling of the Twinkly integration in Home Assistant.
- If the add-on stops while streaming, the garland is left in real-time mode; at its next start the add-on begins a new
  `random` round on it.

## Sensors

The sensors are picked in the editor, one per slider, reading or colour choice: an entity (optionally an attribute, e.g.
`sun.sun` / `elevation`), the value that maps to 0 and to 1, the reaction (smoothing), the jump sensitivity and "follow
the last 30 minutes". They are saved inside the effect in `/data/wizard.json`. Non-numeric states count as 1 when they are
"on", "home", "playing", "cleaning", "heat", "heating", "open", "detected", else 0.

Access to Home Assistant uses the Supervisor (`homeassistant_api: true`). For development without the Supervisor set
`TWINKLY_HA_BASE` and `TWINKLY_HA_TOKEN` to a Home Assistant URL and a long-lived token.

## Upgrade to 0.40.0 (channels are gone)

On the first start the settings of every channel move into the effects that read it (nothing changes in the picture);
`wizard.json` and `channels.json` are kept as `*.bak-channels`. Files of the formula effects and the backups of older
upgrades are deleted. The upgrades from 0.33 and earlier are not done any more.

## Scanning LED positions

Tab **Scan**: open it on a phone through the https address of Home Assistant (browsers give the camera only to https
pages), darken the room, hold the phone steady with the whole garland in view, press "Open camera", then "Start scan".
The garland switches to real-time mode and shows patterns while the page takes photos; playback is restored afterwards.
Press "Light test" first to see by eye that the garland follows the patterns (no camera needed).
Check the result (green = recognised, blue = found separately, orange = estimated from neighbours), rotate/mirror if
needed and press "Apply to the garland". The previous layout is saved in `/data/layouts/<name>.backup-<time>.json`.

Scan types: *flat wall or window* (every LED visible), *tree, one side* (the far side is estimated along the string) and
*tree, front and back (3D)*: two views, the scan asks you to move the phone to the opposite side after the first one; the
result is a 3D layout (a cone) written to the garland as `3d`. Patterns (selector in the tab): *hue* (default: every LED is
lit in every photo, red = 0 and blue = 1, read pixel by pixel; best for dense strings), *colour bits* (three bits per photo,
fewest photos) and *white on / off*. A style that is not read makes the scan repeat itself with white by itself. The page
locks exposure, white balance and focus where the browser allows (Chrome on Android most; iPhone and Firefox hardly) and
says in the result what it could lock.

## HTTP API (also usable from HA `rest_command`)

- `POST api/play` with `{"effect": "random" | "live:<name>", "devices": ["<name>", ...]}` (empty list = all devices). Returns 502 if no device could play it, 404 for another effect name.
- `GET api/ha/entities`, `GET|PUT api/wizard`, `DELETE api/wizard/<name>`, `POST api/live/play|stop|next`, `POST api/wizard/preview/start|<id>/update`, `GET api/live/preview/<id>/frame`, `POST api/live/preview/<id>/manual|stop`, `GET|PUT api/palettes`, `GET api/status`, `POST api/scan/start|pattern|stop|apply`, `GET api/devices`

## Known issues / tech debt

- **Scan has not been tried with a real phone camera yet.** Tested only on a synthetic camera and on the garland itself
  ("Light test", confirmed by eye). Open points: exposure lock works only on some phones, the camera permission inside the
  Home Assistant ingress iframe is unverified, thresholds may need tuning on real photos.
- **A steady phone (tripod) is required.** Hand shake above ~1.5 px between photos breaks the decoding; the scan now
  detects this and says so. Remaining weak spot at ~1.5 px shake: the single-LED search can pick the edge of a bright
  static light inside the garland area (4 wrong LEDs in the synthetic test). Ideas: mask saturated static sources found in the
  "off" photos, pick the blob nearest to the position predicted from the neighbours instead of the brightest one, confirm
  single-LED results with a second shot.
- **Scan: a tree from the front and the back only.** Four sides ("Tree, all sides") are not done; the two-view merge assumes the
  tree is upright and roughly a cone, and the add-on's own effects still use x, y of the layout, not z. A 3d layout written to the
  device is not verified on a real garland. Syncing two garlands is also open (the tree is not online; group/sync API of the firmware is unexplored).
- **The device keeps one login token.** Any other client that logs in (the Home Assistant Twinkly integration polls every
  30 s) invalidates ours; xled re-logins, which shows up as `401` / `verify failed` warnings and rare 502 on play. Fix
  options: move on/off of the garland into the add-on and disable the integration, or accept the noise.
- **Proportions are entered by hand** ("Real size of the lit area"). A scan with "keep proportions" gives them automatically
  but only once the scan works well.
- **Not verified:** a local Docker build of the image (only GitHub Actions builds it), the update error seen once at
  02:12 on 2026-11-16 (`update.install ... unknown error`, the update still installed).
- **Ideas, not started (music).** Home Assistant has no audio spectrum: music reactivity needs the audio analysed elsewhere
  (a microphone or a stream tapped by the add-on, or a PC program posting levels); a media player gives only state, volume,
  title and position. The add-on has not been measured on the real Home Assistant host yet.

## Home Assistant entities (MQTT)

Set the broker in the add-on options (the add-on does not look for it by itself):

```yaml
mqtt_host: <broker host, e.g. the EMQX or Mosquitto add-on hostname>
mqtt_port: 1883
mqtt_user: "!secret twinkly_mqtt_user"
mqtt_password: "!secret twinkly_mqtt_password"
```

Every device from `devices` then shows up in Home Assistant through MQTT discovery as `light.<device name in lowercase>`
(spaces and symbols become `_`). Turn it on or off, set the brightness, pick an effect (`random` or `live:<name>`); the
`light.turn_on` call with `effect:` does what `POST api/play` does. Turning on without an effect a garland that is off
starts `random` (if no effect is saved, it stays off); a garland that is already on is left as it is, so a brightness
change never switches the effect. The state is read
from the device every 15 s (not while a live effect runs, then the add-on already knows). The broker user needs access to
`homeassistant/#` and `twinkly/#`. Remove the Home Assistant Twinkly integration of the same devices first or
afterwards, otherwise the entity ids are taken.
