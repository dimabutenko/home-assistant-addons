# 15b — Automations, host side: trigger/action/condition schemas, validator, codegen

> Part of the split of task 15 (decisions in `ARCHITECTURE.md`, "Filters and automations (task 15)"). Needs 15a (durations, catalog loader pattern). The firmware side is 15c; this task only produces and tests generated code, it does not make it run.

## Goal
Entities can carry ESPHome-style automations that the engine validates and compiles to Rust. First version covers the "press a button, switch a relay" cases:

```yaml
binary_sensor:
  - platform: gpio
    id: button
    name: Button
    pin: 5
    on_press:
      then:
        - switch.toggle: relay
switch:
  - platform: gpio
    id: pump
    name: Pump
    pin: 10
    on_turn_on:
      then:
        - delay: 10min
        - switch.turn_off: pump
```

## Scope
- **Catalog as schemas (D3):** new kinds `trigger`, `action`, `condition` in `schemas/triggers/`, `schemas/actions/`, `schemas/conditions/`.
  - A trigger file says which entity kind carries it and the YAML key: `on_press`, `on_release` (binary_sensor), `on_value` (sensor, runs on the **filtered** value, exposes `x`), `on_turn_on`, `on_turn_off` (switch). Its config is `{then: [actions], mode?}`; the schema also declares what the trigger provides (`x: f32` for `on_value`).
  - Actions: `switch.turn_on`, `switch.turn_off`, `switch.toggle` (value = switch `id`, ESPHome short form; the object form `{id: ...}` is also accepted), `delay` (duration, D4), `if` (`condition`, `then`, optional `else`). Conditions: `switch.is_on`, `switch.is_off`, `binary_sensor.is_on`, `binary_sensor.is_off`, `sensor.in_range` (`id`, `above`/`below`). Verify each name and shape against the ESPHome schema/docs first; adjust.
- **Attaching triggers:** the entity schemas (`common/entity.json` or the `binary_sensor`/`sensor`/`switch` kinds' fragment) allow the `on_*` keys of the catalog for their kind; the validator checks which keys are legal for the instance kind from the trigger catalog, not from a hard-coded list.
- **Validator:** every `id` in an action or condition must exist and have the right entity kind (error at the YAML path of the reference); `then` non-empty; limits (constants in one place, errors with path): at most 16 actions per `then`, `if` nesting depth <= 3, at most 32 automations per device, `delay` between 1 ms and 1 h; `mode` accepts only `single` (ESPHome's default; `restart`/`queued`/`parallel` are errors with the message "mode not supported yet"). A switch that is turned on/off by an automation must not be a stub.
- **Codegen:** one `#[embassy_executor::task]` per automation emitted next to the entity tasks (`quote` + `prettyplease`, deterministic), calling a small API of `runtime::automation` that 15c will implement: `wait_slot`, `Trigger::next().await`, `switch_set(slot, bool)`, `switch_toggle`, `delay_ms`. Conditions and `if` become plain Rust `if` on values read through that API. The generated code must not contain anything derived from user text except identifiers produced by the existing id rules (ids are `[a-z][a-z0-9_]*`, durations are numbers).
- Endpoints `GET /api/triggers|actions|conditions` (raw schema files, same as `/api/filters`).
- Docs: `ARCHITECTURE.md` (codegen contract: automation tasks), README, CHANGELOG + minor version bump (docs may state clearly that automations are generated but run only after 15c; release the version bump together with 15c if 15b alone would ship a feature that does nothing - decide and record in the HANDOFF).
- **Out of scope:** runtime implementation (15c), `interval`/`on_boot` (15c), expressions in conditions (15d), `mqtt.publish`/`logger.log`/`homeassistant.service` actions, `wait_until`, scripts, `mode` other than `single`, UI (15e).

## Constraints
- Codegen emits code that only calls the documented `runtime::automation` API; no string-concatenated Rust; no user text in the generated source other than validated identifiers and numbers.
- The schemas stay the single source of truth: no trigger/action name in `validate.rs`/`codegen.rs` except through the catalog entry's declared `firmware` variant.
- Every error has a YAML path.

## Verification
- `cargo test --workspace` (new tests: catalog loads; each action/condition valid and invalid; unknown id; id of the wrong kind; limits; `mode: restart` rejected; golden generated file with a button -> relay automation and a `delay` + `if` example) and `cargo clippy --workspace --all-targets`.
- The golden file is **not** compiled against the firmware in this task (the API appears in 15c); say so in the HANDOFF.

## Definition of Done
- Catalog, validator, codegen and endpoints done and tested, limits documented, docs updated, `00-index.md` + `HANDOFF.md` updated (next: 15c).
