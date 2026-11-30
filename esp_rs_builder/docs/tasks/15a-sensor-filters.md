# 15a — Sensor filters: schema kind, validator, codegen, firmware pipeline

> Part of the split of task 15 (decisions D1-D6 are in `ARCHITECTURE.md`, "Filters and automations (task 15)"). Order: 15a -> 15b -> 15c -> 15d -> 15e.

## Goal
A numeric sensor accepts an ESPHome-style `filters:` list and the firmware applies it between the driver and the entity slot, so the value Home Assistant sees (and automations later react to) is the filtered one.

```yaml
sensor:
  - platform: pulse_counter
    id: flow
    name: Flow
    filters:
      - multiply: 0.1
      - sliding_window_moving_average: {window_size: 5, send_every: 5}
      - delta: 0.5
```

## Scope
- **Filter catalog as schemas (D3):** new schema kind `filter`, files `schemas/filters/<id>.json`: `id` (ESPHome key), `title`, `applies_to: ["sensor"]`, `config` (JSON Schema of the value: a scalar such as `multiply: 0.1`, or an object), `firmware.variant` (enum variant of `runtime::filter::Stage`), `state` (how much static storage a stage needs, e.g. `window_size` floats). Loaded and embedded like the other schemas (`build.rs`), served by `GET /api/filters` (raw files, like `/api/components`).
- **First set (8):** `offset`, `multiply`, `clamp` (`min`, `max`), `calibrate_linear` (list of `from -> to` points, at least 2, distinct `from`), `sliding_window_moving_average` (`window_size` 1..=60, `send_every`), `exponential_moving_average` (`alpha` 0..=1, `send_every`), `throttle` (duration), `delta` (absolute number). Names and option names are ESPHome's; **verify each against the ESPHome schema/docs before writing the schema** (the list here is from memory) and drop or rename any that differ. Not in this task: `heartbeat`, `throttle_average`, `median`, `quantile`, `min`/`max`, `filter_out`, `or`, `lambda` (timers or expressions; later).
- **Where `filters:` is allowed:** a `filters` property (array of single-key objects) in `schemas/common/sensor.json`, so every numeric sensor extending it gets it. Multi-aspect sensors (e.g. `bme280` with `temperature`/`humidity`/`pressure` sub-objects): check how their schemas are shaped and allow `filters` inside each sub-sensor object; decide and record how (extend the nested schemas through the same fragment).
- **Validator (`validate.rs`):** each item must have exactly one key that names a catalog filter whose `applies_to` contains the entity kind; the value is validated against the filter's `config`; errors carry the YAML path `...filters[i]`. Cross-field rules in code: `calibrate_linear` points distinct, `send_every` <= `window_size`, `clamp.min <= clamp.max`. Duration values (`throttle: 2s`) accept `<number>ms|s|min|h` and are converted to milliseconds (D4); anything else is an error at the path.
- **Codegen:** for every filtered sensor aspect emit a `static` chain (stages as a const array; one `StaticCell`/`static` buffer per window stage sized exactly from the config) and, before the driver tasks are spawned, `runtime::filter::install("<id>", "<aspect>", &CHAIN)`. Output stays `quote` + `prettyplease`, deterministic.
- **Firmware (`runtime/filter.rs`):** `enum Stage` + `Chain` (state in a `critical_section` mutex or a `Mutex<RefCell<..>>`), a fixed-size install table (like `Registry`, size constant next to `MAX_NUMERIC_SENSORS`), and `Slot::publish(&self, value: f32)` in `entity.rs`: looks up the installed chain for the slot's key (once, cached), runs the stages, and sends the result with `state.sender().send` unless a stage drops the value (`throttle`, `delta`, the moving averages between `send_every` steps). Without a chain `publish` is the old behaviour. Migrate numeric drivers (`bme280`, `pulse_counter`, any other) from `state.sender().send(v)` to `publish(v)`; switches and binary sensors are untouched.
- **Importer:** `x-esphome-unsupported` notes that mention filters are not removed for stubs (a stub still builds nothing); no change except that the note text for ported sensors no longer says filters are unsupported if the shape now matches (check `esphome_import.rs` lines around 357).
- Docs: `ARCHITECTURE.md` (component contract: remove "filters out of scope"), `docs/PORTING.md` (drivers must call `publish`), README (list of filters), CHANGELOG + minor version bump.
- **Out of scope:** binary sensor filters (`invert`, `delayed_on`, ...; the existing `debounce_ms` stays), UI forms (15e), expressions (15d), timers inside filters.

## Constraints
- `firmware/` stays strict `no_std`: no heap, no `unwrap`/`expect`/panicking indexing or arithmetic; a window index wraps with a checked operation; a NaN or infinite input is passed through unchanged by `offset`/`multiply`/`clamp`, ignored by the averages (no poisoning of the window), and never panics.
- No new dependency (no `libm`; none of the 8 filters needs it).
- The schemas stay the single source of truth: the validator and codegen know no filter by name outside the catalog loader except the small cross-field rules above, which are keyed by the schema's `id`.
- Chains and windows are static; the number of filtered aspects per device is bounded by the install table size (validator error when exceeded, not a runtime failure).

## Verification
- `cargo test --workspace` (new: catalog loads, each filter accepts a valid and rejects an invalid value with the right path, unknown filter, wrong `applies_to`, duration parsing, golden `generated.rs` with a chain) and `cargo clippy --workspace --all-targets` (shell with `~/.cargo/bin` on PATH).
- Firmware: `cargo check` for the `esp32c6` target (and `esp32s3` if the toolchain is there). The stage maths is written as pure functions; if the firmware crate can run host unit tests, run them, otherwise say plainly that the maths was only compile-checked.
- Not verifiable here: behaviour on hardware, memory use on the chip (state it).

## Definition of Done
- Catalog, validator, codegen and firmware pipeline in place for the 8 filters, drivers publish through `Slot::publish`, tests and checks above pass (or are reported as not run), docs/CHANGELOG/version updated, `00-index.md` + `HANDOFF.md` updated (next: 15b).
