# 06: Ready two-layer effects

## Goal
The liked previews are in the Library, assembled from the parts of tasks 01-05 and bound to sensors.

## Scope
- The 12 first effects of `renders/render.py`, the 12 two-layer ones of `renders/render_layers.py` and the best of the spark behaviours over calm bases; missing base
  layers (curtain, interference waves, ...) as new patterns or extensions of existing ones. Bases never go black.
  The two sets share names: give them distinct ones. May be split into two sessions.
- Show the user the list with the sensor of each effect before seeding.

## Constraints
- "No copies": extend an existing pattern or effect where one already does something alike.
- Only always-present sensors (no PC sensors). Ready effects do not come back once deleted.

## The list (approved by the user; part A done in 0.50.0)
Part A (first session): the 12 two-layer effects (bases = existing patterns with base brightness about 0.3) and 11
spark scenes over calm bases. New code: a second wave source in "Ripples", "faster higher up" for the own clocks of
"Sparks", seeding of ready effects by key. Part B (second session): the 12 effects of `render.py` under other names.

| # | Name | Base + top | Sensor | It drives |
|---|------|------------|--------|-----------|
| 1 | Neon snow | wave + sparks, new sets | `sensor.outside_temperature_temperature` | colder: more sparks |
| 2 | Glowing embers | wave + short sparks | `sensor.main_energy_sensor_power` | share of sparks |
| 3 | Golden ratio | wave + golden clocks | `sun.sun` elevation | lower sun: more sparks |
| 4 | Interference | two-source ripples + sparks following it | `sensor.keenetic_titan_wifistation_internal_downlink_speed` | speed of the waves |
| 5 | Fireflies in step | wave + clocks falling into step | `sensor.living_room_temperature_temperature` | flash rate |
| 6 | RGB dice | wave + new sets, six colours | `sensor.system_monitor_processor_use` | changes a second |
| 7 | Pendulums | wave + clocks faster higher up | `weather.forecast_home` wind_speed | speed |
| 8 | Northern lights | aurora + sparks following it | `sensor.outside_temperature_temperature` | colour shift |
| 9 | Galaxy | spiral + sparks following it | `sensor.vpn_hutor_download_speed` | turning speed |
| 10 | Chaos | wave + new sets, spread strength | `sensor.outside_temperature_humidity` | changes a second |
| 11 | Salute | wave + fireworks | `sensor.main_energy_sensor_power` | rockets a second, jump: salvo |
| 12 | Candy frost | candy stripes + white twinkle | `sensor.outside_temperature_humidity` | share of sparks |
| 13 | Flocks of light | sparks in flocks | `sensor.keenetic_titan_clients_wifi` | share of sparks |
| 14 | Travelling bell | sparks round a moving height | `sensor.living_room_temperature_temperature` | speed of the band |
| 15 | Runners | runners in lanes | `sensor.keenetic_titan_wifistation_internal_downlink_speed` | speed |
| 16 | Keep apart | pushing apart | `sensor.keenetic_titan_clients_wifi` | number of points |
| 17 | Chain reaction | chain reaction | `sensor.main_energy_sensor_power` | chains a second, jump: more chains |
| 18 | Stars at dusk | stars at dusk | `weather.forecast_home` cloud_coverage | clear sky: more stars |
| 19 | Drizzle | rain drops | `sensor.outside_temperature_humidity` | share of drops |
| 20 | Wind in leaves | wind in leaves | `weather.forecast_home` wind_speed | gusts a second |
| 21 | Coals in the wind | coals | `sensor.tenko_power` | breaths a second |
| 22 | Still water | drops on water | `sensor.water_purifier_water_consumption` | jump: a drop |
| 23 | Sunflower | sunflower | `sun.sun` elevation | speed |

## Merged from task 17 (user, 2026-12-14; done after task 19)
Written and released in 0.58.0 (spec `17-layer-centre.md`): "Centre, across" and "Centre height" on the layers. What is
left is the user's look on the garland, together with the ready effects: move the centre of a few layers and see that the
picture follows.

## Try-on, checked here (user, 2026-12-14)
Task 22 (1.5.0) was closed without the user's look. Check it with this task: "Try on" on the garlands through ingress, on
a phone too; edits, the value by hand and the test jump reach the garlands; it ends on "back", another page and a closed
tab.

## The panel of random variants, checked here (user, 2026-12-14)
Task 24 (1.6.0) was closed without the user's look. Check it with this task, through ingress, on a phone too: the panel
beside the preview and as a bottom sheet, the levels and locks, a tile tapped, "More like this", the earlier sets,
nothing saved without "Save", and the panel together with "Try on".

## Verification
- Every seeded effect renders; renders shown to the user; then the user's check on the garland.

## Definition of Done
- Effects in the Library, CHANGELOG, index and `HANDOFF.md` updated.
