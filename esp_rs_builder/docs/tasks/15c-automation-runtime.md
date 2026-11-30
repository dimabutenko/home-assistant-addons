# 15c — Automations, firmware side: `runtime::automation`, `interval`, `on_boot`

> Part of the split of task 15. Needs 15a (`Slot::publish`) and 15b (generated tasks that call this API).

## Goal
The generated automation tasks of 15b compile and run on the chip: a trigger fires, actions run in order, `delay` waits, `if` branches, switches change state and Home Assistant sees the new state. Also make the `interval` stub a real component and add `on_boot`.

## Scope
- **`firmware/src/runtime/automation.rs`** with exactly the API 15b generates against (adjust 15b's golden file in this task if the API needs a different shape; record it): `wait_slot` (poll `Registry::find` every 50 ms until the owning driver has claimed the slot, log once and keep waiting after 10 s), a trigger wrapper over a `Watch` receiver (`next().await` yields the new value; edge helpers for `on_press`/`on_release`/`on_turn_on`/`on_turn_off`: fire on the change, not on the first value after boot unless the value differs from the initial state), `switch_set` / `switch_toggle` (write `slot.command.signal(v)`; toggle reads the current `state`), `delay_ms` (`Timer::after`).
- **Receivers:** `WATCH_RECEIVERS` in `entity.rs` is 3 (MQTT, HA link, spare) and is full. Raise it (constant, with the RAM cost per slot computed and written next to it) so each automation can hold one receiver, and make the number of automations per slot visible to the validator (15b limit of 32 automations per device stays; the validator also refuses more automations on one entity than free receivers).
- **Execution model:** one Embassy task per automation, run-to-completion; mode `single`: a trigger that arrives while the actions are still running is dropped (ESPHome's default). State is only read/written through the slots; no shared mutable statics besides the registries.
- **`interval`:** change `schemas/components/interval.json` from `stub` to ready (`firmware.module` for the automation task, no pins), fields `interval_ms` and `startup_delay_ms` as today, plus `then`; generated task = loop of `Timer` + actions (the engine already imports the stub; keep ids and `x-esphome-source`). Ticks are scheduled from the previous start (no drift accumulation beyond one action run), a run that takes longer than the period skips the missed ticks.
- **`on_boot`:** top-level `esphome:`-style place decided here (check how the device name/board are declared in the current YAML and in the ESPHome importer; keep ESPHome's `esphome: on_boot: priority/then` shape if the device block allows it, otherwise a documented `on_boot:` list at the top level). Runs once after `setup` has spawned everything and the slots exist; `priority` is accepted for compatibility and ignored with a validator **warning** if the engine has warnings, otherwise accepted silently and documented.
- Docs: `ARCHITECTURE.md` (firmware runtime section: automation model, receiver count), `docs/PORTING.md` if drivers need to do anything (they should not), README (automation examples), CHANGELOG + minor version bump.
- **Out of scope:** modes other than `single`, expressions (15d), actions beyond the 15b set, persistent state across reboots.

## Constraints
- Strict `no_std` rules of `firmware/CLAUDE.md`/`esp_rs_builder/CLAUDE.md`: static allocation, no `unwrap`/`expect`/panicking indexing in runtime loops, typed channels only. A missing slot never panics: the automation keeps waiting and logs.
- No new dependency (record it in HANDOFF if one turns out to be unavoidable).
- A faulty automation (e.g. toggling itself in a loop) must not starve other tasks: every loop awaits at least one timer or a trigger; document the "turn on, delay, turn off itself" pattern as supported, and a self-retriggering `on_turn_on -> switch.turn_on` as the user's responsibility.

## Verification
- `cargo test --workspace`, `cargo clippy --workspace --all-targets` (the engine golden files of 15b/15c stay in sync with the API).
- `cargo check` of `firmware/` for `esp32c6` (and `esp32s3` if available) **with a generated.rs that contains automations** (the 15b example config); this is the first time that code compiles.
- Not verifiable here: behaviour on hardware (button -> relay, delay timing, interval drift, receiver exhaustion), HA showing the switch change. List them as not verified; offer a one-device manual test script for the user.

## Definition of Done
- Generated automations compile for the target, `interval` is a ready component, `on_boot` works as specified, receiver count raised with the RAM note, docs/CHANGELOG/version updated, `00-index.md` + `HANDOFF.md` updated (next: 15d).
