# HANDOFF

## Status
- **Tasks 01-09 DONE.** 09 = boards: chip-level schemas vs development boards (`chip_base`), first board Seeed XIAO ESP32-C6. Version 0.2.0. **Tasks 10-15 are specified (TODO)**, order: 10 component porting kit (+ `pulse_counter` for the user's water-flow Hall sensor) -> 11 ESPHome schema import + stubs -> 12 `!secret` backend -> 13 YAML editor with Code/Split/Visual modes (own CodeMirror 6) -> 14 secrets UI; 15 = filters/automations draft (not prioritized).
- Verified in task 09: `cargo test --workspace` passes (19 validator tests incl. 11 new board tests, incl. `from_dir` == `embedded` parity), `cargo clippy --workspace --all-targets` clean, `cd ui && node --test test/` (11 pass) and `node --check` on changed `.js`. `builder-server` run locally: `GET /api/boards` lists `xiao_esp32c6` (label, 17 resolved pins, C6 target); `POST /api/validate` of a XIAO YAML with a switch on GPIO22 returns no diagnostics, `/api/generate` emits `generated.rs` with `BOARD = "xiao_esp32c6"`; GPIO3 is refused with the RF-switch note.
- **XIAO pin facts verified** (not from memory) against the Seeed wiki, schematic v1.0 (260114) and the Arduino `pins_arduino.h`; sources are in the schema `description`. LED polarity (active low) comes from the schematic only, not the wiki.
- **NOT verified (cannot run here):** browser rendering of the new pinout drawing (labels `D4 . 22`, widened SVG, 7+4 pin layout) and the pin-label hint next to pin inputs; a real build/flash on a XIAO board; whether GPIO15 = LOW lights the LED on hardware.
- Still unverified from earlier tasks: Docker is not installed here, so `docker build`, the image, a real build inside it, the CI workflow and installation on the real Home Assistant never ran (also `/data` without `noexec`, first-build memory/time on aarch64, GHCR package visibility); DOM code of the UI in a browser; Web Serial flashing on a real ESP32-C6; ESP32-S3 build; firmware Wi-Fi/MQTT on hardware.
- Review: `addon-reviewer` run on task 09; fixed: a board file can no longer replace another board (own `id` required, duplicate ids are a load error), malformed `pins`/`flags` are load errors, `allow_flags` can never waive `usb`/`flash`/`reserved`, a derived board does not inherit the chip's `defaults`/`notes`, active-low warning for the LED, pinout chip text centred, pin label hint refreshed on board change. Committed locally, **not pushed**.
- **Open risk (not verified on hardware): the firmware does not drive the XIAO RF switch** (GPIO3 low = on, GPIO14 low = built-in antenna; the Arduino core does this in `initVariant`). The validator forbids the user from driving those pins, so on a real XIAO Wi-Fi may be weak/absent until a later task adds board init (e.g. a `board.init` list in the board schema applied by codegen). The firmware crate was deliberately not changed in task 09.

## Completed artifacts (task 09)
- `schemas/boards/xiao_esp32c6.json` (11 labelled pins, `onboard` user_led GPIO15 + boot_button GPIO9, `reserved` GPIO3/14 RF switch and GPIO12/13 USB).
- `crates/builder-engine/src/schema.rs`: `Board` gets `label`, `onboard`, `reserved`, `Board::note`; `Pin.label`; `Registry::add_boards` loads chip-level files first, then resolves `chip_base` boards (`resolve_board`). `validate.rs`: flag `onboard` = warning, `reserved` = error with the board's note. Tests in `tests/validator.rs`.
- UI: `ui/lib/pinout.js` (`pinLabel`, `pinText`, board `label`), `ui/app.js` (select shows `label`, pin label hint), `ui/style.css`, `ui/test/model.test.js`.
- Docs: `ARCHITECTURE.md` (boards vs chips), `README.md`, `CHANGELOG.md` 0.2.0, `config.yaml` 0.2.0, addon-check `reference.md` version.

## Decisions (task 09)
- Board file shape: `id`, `label`, `description`, `chip_base`, `pins[]` (`gpio`, `label`, `ui`, optional `flags`), `onboard[]` (`id`, `gpio`, `active_low`), `reserved[]` (`gpio`, `note`). Inherited keys (`chip`, `arch`, `target`, `feature`, `toolchain`, `flash_tool`, `wifi`) must not be repeated (load error). Chip-level boards are unchanged; their `label` defaults to the chip name.
- **YAML stores GPIO numbers**, not labels (no `aliases`); the UI shows the label next to the number. Keeps the validator, codegen and pin fields numeric.
- On-board GPIOs that are not broken out (LED 15, BOOT 9) stay usable with a warning; reserved GPIOs (RF switch 3/14, USB 12/13) are errors; every other GPIO that is not broken out (e.g. GPIO8, 10) is `does not exist on board`.
- `GET /api/boards` serves the **resolved** schema (so the UI needs no inheritance logic). `xiao_esp32c6.json` is embedded in the engine via `include_str!` like the others (`EMBEDDED_BOARDS`).
- No new dependencies.
- Encoding note: `ARCHITECTURE.md` still contains stray non-UTF-8 (cp1252) bytes; edit it with byte-safe tools (Edit/Write refuse it). `HANDOFF.md` was rewritten as plain UTF-8/ASCII this turn.

## Known limitations / follow-ups (no task yet)
- The on-board LED/BOOT GPIOs (15, 9) are usable but not drawn on the pinout and get no label hint.
- Power pins (5V/GND/3V3) of a board are not drawn; the drawing only has GPIO rows.
- API has no auth; reachable by other add-ons on the hassio network (and they could download firmware with credentials). Hardening: accept only 172.30.32.2 + loopback (axum `ConnectInfo`). Documented in README.
- The last build ELF (with compiled-in credentials) stays in `/data/work/target`; excluded from backups only.
- Build timeout kills only `cargo`, not its children.
- CI rebuilds on any `esp_rs_builder/**` change (also docs).

## Environment notes / blockers
- `cargo` is not on the Git Bash PATH by default: `export PATH="$PATH:/c/Users/Dima/.cargo/bin"`. `espflash 4.7.0` is in `~/.cargo/bin`.
- Git Bash heredocs that contain a lone `E`/quotes can break; write helper scripts with the Write tool.
- A first real firmware build into an empty work dir takes several minutes.
- Nothing is pushed (push needs explicit approval).

## Token / context assessment
- Task 10 (component porting kit) is a different subsystem (schemas/codegen/firmware); start a **new chat**; the spec, `CLAUDE.md`, `ARCHITECTURE.md` and this file are enough.

## Prompt for next session
```
Work in esp_rs_builder/. Read esp_rs_builder/CLAUDE.md, ARCHITECTURE.md and HANDOFF.md. Tasks 01-09 are DONE. Execute docs/tasks/10-component-porting-kit.md only (follow its Scope/Constraints/Verification; run cargo with ~/.cargo/bin on PATH; use the addon-check skill and the addon-reviewer subagent). When done, update 00-index.md and HANDOFF.md with the prompt for task 11.
```
