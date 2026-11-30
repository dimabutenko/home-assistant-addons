# 20 — Device logs (draft, not prioritized)

> **Re-planned in task 21:** the UI for this is the copied ESPHome-style **logs dialog** (`logs-dialog`, `ansi-log*`) inside the new UI (after task 25b); the research questions below are unchanged.

## Goal
After flashing, the user can watch what the device itself prints, from the same UI, like "Logs" in ESPHome Device Builder: live lines from the running firmware, with a level filter and a download.

## Scope
- **Research first (blocking, not from memory):** what the firmware currently logs and where (`esp-println`/`defmt`/`log` over USB-Serial-JTAG or UART0; level and format), whether the C6 USB-Serial-JTAG console is reachable from Web Serial after flashing, and whether a network log path is realistic (MQTT topic `<device>/log`, or a TCP/UDP log socket) given the no-allocation firmware rules. Write the findings and a choice (serial first, network later, or both) into this spec before implementing; if the choice is large, split it into two tasks.
- **Serial monitor (likely first part):** a **Logs** view in the UI that opens Web Serial (Chrome/Edge, HTTPS or localhost like flashing), shows lines live with timestamps, level colouring, pause, clear, filter and **Download .txt**; reconnect after a reset; no bytes are sent to the device.
- **Network logs (only if the research finds a cheap, safe path):** firmware publishes log lines to MQTT; the server relays them to the UI over the existing WebSocket. Needs broker settings in the add-on options (schema entry, no secrets in the repo) and a firmware change: out of scope until the research says it is small.
- **Docs:** `ARCHITECTURE.md`, README, `CHANGELOG.md` + minor version bump.
- **Out of scope:** remote reflashing (OTA), a command console, metrics/graphs.

## Constraints
- Strict `no_std` in `firmware/` (static allocation, no panicking in runtime loops) if the firmware changes; no secret values in logs (the firmware must not print Wi-Fi/MQTT credentials; check and add a test or a grep-style check).
- Relative URLs only; no new dependency without a `HANDOFF.md` note.

## Verification
- To be written after the research (pure UI parts under `node --test`, `cargo check` for the target if the firmware changes). Hardware-dependent parts cannot run here and must be reported as unverified.

## Definition of Done
- Research recorded, the chosen part implemented and tested as far as possible, docs/CHANGELOG/version updated, `00-index.md` and `HANDOFF.md` updated.
