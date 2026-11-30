# 27 — Implement the `status_led` component (replace the stub)

> Created from task 24: the Create-device wizard writes a GPIO `switch` on the board's user LED because `status_led` is an ESPHome stub (`status: stub`, `firmware: null`) and any config that uses a stub fails validation. This is a **workaround to be removed** by this task.

## Goal
`status_led` works like in ESPHome: an indicator LED that the firmware drives by itself from the device state (e.g. Wi-Fi connecting / connected / error), with no entity in Home Assistant. The wizard then writes `status_led` instead of the LED switch.

## Scope
- **Research first (not from memory):** ESPHome `status_led` behaviour and options (pin, inverted, blink patterns per state) from the ESPHome docs; decide which states this firmware can report (Wi-Fi, MQTT/HA link, error).
- **Schema:** `schemas/components/status_led.json` becomes a real component (no `stub`, `firmware` module and peripherals filled in, `inverted` option, pin caps `output`).
- **Firmware:** `firmware/src/runtime/` task that blinks the pin by state (static allocation, no panics); the state source is the existing Wi-Fi / link state.
- **Codegen + tests:** generated code in `builder-engine` with a fixture, validator tests (no stub error, pin checks incl. the on-board LED warning).
- **Wizard:** `starterYaml` in `web/src/app/pages/wizard-logic.ts` writes `status_led: pin: <gpio>` (+ `inverted: true` for an active-low LED) instead of the `switch`; update `wizard-logic.spec.ts`, `wizard.spec.ts`, `ARCHITECTURE.md` ("Create-device wizard") and remove the workaround note.
- **Docs:** `ARCHITECTURE.md`, README, `CHANGELOG.md` + minor version bump.
- **Out of scope:** other ESPHome indicator components, LED effects, controlling the status LED from Home Assistant.

## Constraints
- `firmware/` stays strict `no_std`; board facts only from `schemas/`.

## Verification
- `cargo test --workspace`, `cargo clippy --workspace --all-targets`, `cargo check` of `firmware/` for the board target, `ng test`; say what could not run (no hardware: the blink pattern is not seen on a real board).

## Research (done in task 27)
ESPHome `status_led.cpp` (dev branch): error = 250 ms period, on 150 ms; warning = 1500 ms period, on 250 ms; else off. Wi-Fi scanning / connecting / cooldown and MQTT disconnected set the warning bit only; nothing in Wi-Fi / MQTT sets error. `pin` is required; `inverted` is a pin sub-option there and a flat key here. This firmware reports: Wi-Fi without an IPv4 address and MQTT session down = warning; radio / station interface cannot start, bad SSID or password length = error (sticky).

## Definition of Done
- A config with `status_led` validates and builds; the wizard writes it; the LED switch workaround is gone; docs/CHANGELOG/version, `00-index.md` and `HANDOFF.md` updated.

## Result (2026-11-30)
- Done: `schemas/components/status_led.json` (real component, `inverted`, pin `allow_flags: [onboard]`), `firmware/src/runtime/status.rs` + `status_led.rs`, hooks in `wifi.rs` (`link_up()`, error flag) and `mqtt.rs` (session flag), codegen accepts a singleton plain component, fixture `valid_c6.yaml` + golden file, 3 validator tests, wizard writes `status_led` (specs updated), docs, CHANGELOG + `config.yaml` 0.18.0.
- Verified: `cargo test --workspace`, `cargo clippy --workspace --all-targets`, firmware `cargo check --features esp32c6` (with the fixture's `generated.rs`), `npx ng test --watch=false` (133 tests), `npx ng build`.
- Not verified: a real board (blink pattern, active-low LED, Wi-Fi/MQTT transitions), ESP32-S3 firmware check (`espup` toolchain), Docker. The pure pattern function `status_led::lit` has no unit test (`firmware/` is a standalone `no_std` crate with no host test target).
- Decisions: no `id` option (singleton); error is sticky and only set for start-up faults, since no other error source exists yet; no new dependency.
