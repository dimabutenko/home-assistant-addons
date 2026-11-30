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

## Definition of Done
- A config with `status_led` validates and builds; the wizard writes it; the LED switch workaround is gone; docs/CHANGELOG/version, `00-index.md` and `HANDOFF.md` updated.
