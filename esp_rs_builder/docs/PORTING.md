# Porting an ESPHome component to esp_rs_builder

A component here is **one schema file + one firmware module**. Nothing in `crates/`, `web/` or `runtime/ha.rs` changes. The contract is in `ARCHITECTURE.md` ("Component contract"); this guide is the step-by-step recipe. The reference port is `pulse_counter` (`schemas/components/pulse_counter.json`, `firmware/src/runtime/drivers/pulse_counter.rs`, fixture `crates/builder-engine/tests/fixtures/pulse_counter_c6.yaml`).

## Recipe

1. **Read the ESPHome component** (`esphome/components/<name>/`): `sensor.py` / `binary_sensor.py` / `switch.py` hold `CONFIG_SCHEMA` (the YAML contract), the C++ files hold the behaviour. The YAML contract is what you copy; the C++ is only a behaviour reference.
2. **Scaffold:**
   ```
   builder-engine new-component <id> --kind <sensor|binary_sensor|switch|bus>
   ```
   (run from the add-on folder, or pass `--root <dir>`). It writes `schemas/components/<id>.json` and `firmware/src/runtime/{drivers|bus}/<id>.rs` and prints the manual steps. It refuses to overwrite and rejects ids that are not lowercase Rust identifiers.
3. **Declare the module:** add `pub mod <id>;` to `firmware/src/runtime/drivers/mod.rs` (or `bus/mod.rs`).
4. **Write the schema** (see the mapping below). Keep ESPHome key names and value spellings. Take shared options with `extends` instead of redefining them.
5. **Write the module.** The Rust `Config` has one field per schema property (except `platform`, pin roles and `x-ref` refs); optional properties without a `default` are `Option<_>`; nested objects are `<Prop>Config`; string enums are `<Prop>` enums with PascalCase variants (`INCREMENT` -> `Increment`, `always_off` -> `AlwaysOff`). `run` receives `(&'static Config, pins by role name, bus refs by property name)`.
6. **Register entities** in `runtime::entity::{NUMERIC_SENSORS, BINARY_SENSORS, SWITCHES}`: `claim(id, aspect)` -> `slot.describe_full(Meta { .. })` -> `slot.state.sender().send(value)`. One slot per reading (`aspect`). The HA link needs nothing else.
7. **Fixture + tests:** add a YAML under `crates/builder-engine/tests/fixtures/`, a validation test (valid, wrong enum, pin conflict) and a codegen golden file (`UPDATE_GOLDEN=1 cargo test -p builder-engine` writes it).
8. **Verify:** `cargo test --workspace`, `cargo clippy --workspace --all-targets`, `cd ui && node --test test/`, and with the fixture copied to `firmware/src/generated.rs` (`builder-engine generate <fixture> -o firmware/src/generated.rs`): `cd firmware && cargo check --release --target riscv32imac-unknown-none-elf --features esp32c6`. Restore `generated.rs` afterwards (`git checkout firmware/src/generated.rs`).
9. **Docs:** README component list, `CHANGELOG.md`, version bump in `config.yaml`.

## ESPHome concept -> ours

| ESPHome | here |
|---|---|
| `sensor:` + `platform: <name>` | same (`yaml_key: sensor`, `platform: <id>`) |
| `cv.declare_id` / `id:` | `id` from `common/entity.json` (`^[a-z][a-z0-9_]*$`) |
| `name`, `icon` | `common/entity.json` |
| `sensor_schema` (`unit_of_measurement`, `device_class`, `accuracy_decimals`) | `common/sensor.json` |
| `update_interval: 60s` | `update_interval_s: 60` (**difference**: unit suffix, plain integer) |
| `filters:`, `on_value:`, `lambda:` | not available yet (task 15) |
| `pin: GPIO4` / `pin: {number, mode, inverted}` | `pin: 4` (flat integer) with a `pins` role in the schema (`caps`: `input`/`output`/`adc`/...); optional flat `pull:` / `inverted:` |
| `cv.use_id(i2c.I2CBus)` / `i2c_id` | `x-ref: i2c_bus` string property (`i2c_id`) + `requires` |
| `cv.Required(k)` | `required` |
| `cv.Optional(k, default=v)` | property with `default` (always a plain value in the Rust `Config`) |
| `cv.Optional(k)` without default | property without `default` -> `Option<_>` in `Config` |
| `cv.int_range(min, max)` | `minimum` / `maximum` |
| `cv.one_of(...)` | `enum` (keep ESPHome spelling) |
| `cv.positive_time_period_*` | integer with unit suffix: `_s`, `_ms`, `_us` |
| `cv.string` | `string` (`minLength: 1` for names) |
| `cv.Schema({...})` nested | nested `object` with `additionalProperties: false` |
| `cv.Optional(k): sensor.sensor_schema(...)` (BME280 `temperature:`) | nested object with `name` (`<Prop>Config { name }`); aspect = the key |
| `i2c.i2c_device_schema(0x76)` `address:` | `address` with `enum` of the legal addresses and the default |
| C++ `setup()` / `loop()` / `update()` | `async fn run` with its own `loop { .. Timer::after_secs(..).await }` |
| `publish_state(x)` | `slot.state.sender().send(x)` |
| `set_internal` / `disabled_by_default` | not implemented |

Rules for the schema: `additionalProperties: false` everywhere; titles for the fields that are not obvious (the UI shows them); no hard-coded factors of one sensor model (YF-S201 pulses per litre, ...): the user sets `unit_of_measurement` (and later `filters`).

## Choosing the Rust driver

1. A maintained **`embedded-hal` 1.0 crate** (async via `embedded-hal-async`, or blocking over a shared bus wrapper) beats own code. Check: `no_std`, `embedded-hal = 1.x`, async feature, last release, license.
2. Without an async variant, drivers that are pure register maps can run on the shared bus through `embassy_embedded_hal::shared_bus::asynch::i2c::I2cDevice` only if they take `embedded-hal-async`; a blocking-only crate needs an adapter or own code.
3. Own code is fine for small devices (the BME280 driver in `runtime/drivers/bme280.rs` is ~150 lines, integer compensation from the datasheet). Keep the arithmetic overflow-safe and avoid `unwrap()`/indexing in loops.
4. A new dependency is added to `firmware/Cargo.toml` with the version verified on crates.io and recorded in `HANDOFF.md`.

### Driver crates considered

Existence and latest version checked with `cargo search` on 2026-11-29; **everything else (no_std, embedded-hal 1.0 / async support, correctness) is unverified** and must be checked per crate before use.

| Sensor / device | crate (latest) | note |
|---|---|---|
| BME280 / BMP280 | `bme280` 0.5.1, `bme280-rs` 0.4.1, `bmp280-ehal` 0.0.6 | project uses own code |
| AHT20 | `aht20-async` 1.0.0 | async by name |
| SHT3x / SHT4x | `sht3x` 0.1.1, `sht4x` 0.2.0 | |
| SCD4x (CO2) | `scd4x` 0.6.0 | |
| BH1750 (light) | `bh1750` 0.1.0 | |
| INA219 (power) | `ina219` 0.2.1 | |
| ADS1115 (ADC) | `ads1x1x` 0.3.0 | |
| VL53L0X (distance) | `vl53l0x` 1.2.0 | |
| DHT11/22 | `dht-embedded` 0.4.0 | timing sensitive, needs a GPIO with delay |
| DS18B20 (1-Wire) | `ds18b20` 1.0.0 | needs a 1-Wire bus driver too |
| HX711 (load cell) | `hx711` 0.7.0 | |
| PCF8574 / MCP23017 expanders | `pcf857x` 0.5.0, `mcp23017` 1.1.0 | |
| SSD1306 OLED | `ssd1306` 0.10.0 | display kind not designed yet |
| WS2812 LEDs | `esp-hal-smartled` 0.18.0, `smart-leds` 0.4.0 | RMT based |
| LIS3DH accelerometer | `lis3dh-async` 0.9.3 | |
| MPU6050 IMU | `mpu6050` 0.1.6 | |
| MAX31865 / MAX6675 | `max31865` 0.1.1, `max6675-hal` 1.0.1 | SPI |
| LD2410 presence radar | `ld2410` 1.0.0 | UART |
| PMS7003 dust, MH-Z19C CO2 | `pms-7003` 0.3.0, `mh-z19c` 0.3.0 | UART |

Peripheral-level components (pulse counter, PWM, ADC) are built directly on `esp-hal` instead.

## Checklist before calling a port done

- [ ] schema loads (`Registry::embedded()`), `additionalProperties: false`, `required` correct, defaults match ESPHome
- [ ] ESPHome key names / enum spellings kept; every difference listed in the schema `title`s or in `ARCHITECTURE.md`
- [ ] shared options via `extends`, not copied
- [ ] pin roles have the right `caps` (`input`, `output`, `adc`, ...); `allow_flags` only when really tolerated
- [ ] module: claims slots in the shared registries, `describe_full`, no `unwrap`/`expect`/indexing, no heap, no panics in the loop, errors logged and retried
- [ ] fixture, validation tests, codegen golden file; UI form check (`web/src/app/device/*.spec.ts`)
- [ ] firmware `cargo check` with the fixture's `generated.rs`
- [ ] README component list, CHANGELOG, version bump
- [ ] what could not be tested (hardware) is written down in `HANDOFF.md`, not claimed

## Worked example: `pulse_counter`

ESPHome `sensor: platform: pulse_counter` counts edges and reports pulses/min (+ optional `total`).

- **Schema:** `pin` (role, cap `input`), flat `pull`, `unit_of_measurement` default `pulses/min`, `count_mode: {rising_edge, falling_edge}` with ESPHome's `DISABLE|INCREMENT|DECREMENT` (defaults `INCREMENT` / `DISABLE`), `internal_filter_us` (ESPHome `internal_filter: 13us`; max 25 = 1023 APB cycles on the C6), `update_interval_s`, optional `total: {name}`; `id`, `name`, `icon`, `device_class`, `accuracy_decimals`, `update_interval_s` come from the shared fragments.
- **Driver:** the hardware PCNT of the chip through `esp-hal` (`esp_hal::pcnt`, 4 units on ESP32-C6 and ESP32-S3), not an edge-interrupt task: the hardware counts edges without waking the CPU, has a glitch filter, and `esp-hal` 1.2.3 exposes it (`unstable` feature, already enabled). One `Pcnt` is created in `init_shared(p.PCNT)` (codegen emits it once) and its four units are handed out per instance, so up to **4 pulse counters** work at the same time (`max_instances: 4`, the validator refuses a fifth).
- **Counting:** the free-running 16-bit counter is polled every 500 ms and the difference of two reads is taken with wrapping arithmetic (exact up to 32767 pulses per poll, about 65 kHz), pulses are summed in 64-bit; the rate is `pulses * 60000 / elapsed_ms` per report window. `total` is the sum since boot (`f32`, exact up to 16.7 million pulses).
- **Flow sensors:** the module knows nothing about litres. For a YF-S201 style sensor (5 V, Hall, about 7.5 Hz per L/min, i.e. roughly 450 pulses per litre; check the datasheet of your sensor) set `unit_of_measurement` accordingly and convert later with `filters: multiply` (task 15) or in Home Assistant.
- **Wiring (not verified on hardware):** YF-style sensors and the A3144 Hall module run on 5 V; the ESP32 inputs are **3.3 V only**, so put the signal through a level shifter (e.g. a BSS138 module) or a divider. Open-collector outputs (A3144) need a pull-up to 3.3 V: use `pull: up` or an external resistor. GPIO4, 5, 8, 9, 15 are strapping pins on the ESP32-C6 (the validator warns).
- **Not verified:** real counting on hardware; the glitch filter conversion assumes the APB clock of the default esp-hal presets (40 MHz on ESP32-C6, 80 MHz on ESP32-S3; `APB_MHZ` in the module), so the 13 us default is about 520 cycles on the C6; `total` is `total_increasing` in Home Assistant only when no edge decrements.

## From an ESPHome stub to a real component (task 11)
Many ESPHome components already exist as `"status": "stub"` schemas (see `docs/ESPHOME_IMPORT.md`; the UI lists them greyed out). To port one:
1. Read the stub `schemas/components/<id>.json` and its `x-esphome-unsupported` notes: the option names and types are ESPHome's, the notes list what was not mapped.
2. Get the firmware skeleton: either write the module by hand from `crates/builder-engine/templates/*.rs.tpl`, or run `builder-engine new-component <id> --kind <kind> --root <tmp>` in a scratch directory that has `schemas/{boards,common,components}` (copy them **without** the stub, otherwise the scaffold stops with "already exists") and an empty `firmware/src/runtime/drivers/`, then move the generated `.rs` module into `firmware/`. The stub itself stays the schema file you edit.
3. Edit the stub into the real schema: delete `"status": "stub"`, `"x-esphome-unsupported"` and (once everything is mapped) keep `"x-esphome-source"` for provenance; replace `"firmware": null` with `{"module": "runtime::drivers::<id>"}`; apply the naming rules above (unit suffixes, flat pins, `extends`), tighten ranges, set `required`.
4. Add the firmware module and the `pub mod <id>;` line, a fixture + tests, the golden file, firmware `cargo check` (the checklist above).
5. The loader enforces the flip: a schema without `status` must have a `firmware` block, a `stub` must not have one. Until step 3 is complete the component stays a stub and the UI keeps it greyed out.
