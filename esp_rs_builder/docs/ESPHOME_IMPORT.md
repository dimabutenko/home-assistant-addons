# Importing ESPHome components as stubs (task 11)

A **stub** is a component schema with `"status": "stub"` and `"firmware": null`. It carries ESPHome's option names so the porting backlog is visible in the UI (greyed out, "not implemented") and the keys are ready when somebody writes the firmware module (`PORTING.md`).

## Licence decision (checked 2026-11-29 against the LICENSE files)
| Source | Licence | Used? |
|---|---|---|
| `esphome/esphome-schema` (the actions that generate and publish the schema) | Apache-2.0 | only as the place to download `schema.zip` releases |
| Language schema data: generated from the Python code of `esphome/esphome` by `script/build_language_schema.py` | Python and all non-C++ files: MIT | **yes**: option names, `Required`/`Optional`, types, enum values, defaults, pin modes, `use_id` targets |
| `docs` texts inside the published schema: merged in from `esphome/esphome.io` by the same workflow | **CC BY-NC-SA 4.0** | **no**: dropped by the importer; a test feeds it fake `docs` text and checks nothing survives; fixtures are stored without `docs` |
| ESPHome C++ components | GPLv3 | **no** (no code is copied) |

Decision: stubs may be committed. They are structural data from MIT code; the MIT notice is kept in `NOTICE`, each stub records its source (`x-esphome-source`: schema key + ESPHome release). Nothing from the NonCommercial/ShareAlike documentation layer is stored, and the importer never writes a `description`. This is an engineering reading of the licence files, not legal advice; if the add-on is ever distributed commercially or the importer starts copying descriptions, re-check it.

## Run the importer (developer machine; the add-on itself never needs the network)
```
gh release download 2026.11.1 -R esphome/esphome-schema -p schema.zip
unzip schema.zip -d esphome-schema            # -> esphome-schema/schema/*.json
docs/esphome-seed.sh esphome-schema/schema 2026.11.1     # the seed set below
# or a single component:
cargo run -p builder-engine -- import-esphome --from esphome-schema/schema --esphome-version 2026.11.1 sht4x.sensor
```
`import-esphome --from <dir> --esphome-version <v> [--out schemas] [--kind <kind>] [--list] [--id <id>] <name[.domain]>...`
- `name` = a plain component (`uart`, `ads1115`: yaml key `name`), `name.domain` = a platform (`dht.sensor` -> `sensor: - platform: dht`).
- Specs are processed in order; list hubs (`uart`, `ads1115`) first, later specs resolve their `use_id` options (`i2c_id`, `uart_id`, `ads1115_id`) against components that exist (shipped ones and earlier imports) as `x-ref` + `requires`.
- The id is the name; `<name>_<domain>` if a hub with the same name exists (`ads1115` + `ads1115_sensor`); `--id` overrides it (`gpio.one_wire` -> `one_wire`).
- `--kind` overrides the kind (default: the domain, `platform` for plain components); `--list` writes a plain component as a YAML list.
- A ported (non-stub) component is never overwritten and a second owner of the same yaml key + platform is refused; re-importing a stub replaces it (newer ESPHome release).

## Mapping rules
- `integer`/`float`/`boolean`/`string` -> same JSON Schema type with the default; `enum` -> `enum` (numeric if all values are numbers: `sample_rate: 860`), default kept only if it names a value.
- `pin` -> flat integer + a `pins` role (`caps` from the pin modes); a pin option named `pin` / `*_pin` without a type is recognised by name.
- Time options -> unit suffix (`update_interval_s`, `internal_filter_us`, `interval_ms`); frequencies -> `_hz`; `update_interval` reuses the shared `sensor` fragment.
- `sensor._SENSOR_SCHEMA` and the other entity bases -> `extends` (`entity`, `sensor` fragments), `name` becomes required; sub-sensors (`temperature:`) get the same options inlined.
- `use_id` -> `x-ref` when a component owns that class namespace, otherwise a plain string.
- Typed schemas (variants) are merged with everything optional; triggers (`on_*`, `then`) are skipped.
- Everything else is listed in `x-esphome-unsupported` (identical messages are grouped: `message: path, path`). Read it before porting.

## Seed set (23 stubs, ESPHome 2026.11.1)
Buses/hubs: `uart`, `spi`, `one_wire` (from `gpio.one_wire`), `ads1115`, `status_led`, `interval`. Sensors: `dht`, `dallas_temp` (DS18B20), `aht10`, `sht3xd`, `sht4x`, `scd4x`, `bh1750`, `ads1115_sensor`, `ina219`, `adc`, `hx711`, `hlw8012`, `ntc`, `max31855`, `pmsx003`. Other: `ledc` (output), `sntp` (time). Chosen as widely used I2C / 1-wire / analog / SPI / UART sensors plus the buses they need; `light` platforms are not in the seed (the shared light options are not modelled yet).

> `status_led` was ported in task 27 (a real component, no longer a stub).

## Limits of a stub
It checks key names, types, enums and pin capabilities only. ESPHome allows more (`state_class`, `filters`, `on_*`, `!lambda`, `never` for `update_interval`, pin schemas with `inverted`/`mode`); those are rejected by the stub's `additionalProperties: false` or not modelled until the component is ported (and then follow the component contract, which differs from ESPHome in the documented ways).
