# HANDOFF

## Status
- **Tasks 01-10 DONE.** 10 = component porting kit + `pulse_counter`. Version 0.3.0. **Tasks 11-16 are specified (TODO)**, order: 11 ESPHome schema import + stubs -> 12 `!secret` backend -> 13 YAML editor with Code/Split/Visual modes (own CodeMirror 6) -> 14 secrets UI; 15 = filters/automations draft (not prioritized); 16 = complete XIAO ESP32-C6 pinout drawing (5V/3V3/GND and the extra pads; requested by the user, needs sourced research first).
- Verified in task 10: `cargo test --workspace` (all pass: 12 new tests in `tests/porting_kit.rs`, pulse_counter golden file, `from_dir` == `embedded` incl. resolved components and common fragments), `cargo clippy --workspace --all-targets` clean, `cd ui && node --test test/` (12 pass) and `node --check` on all `.js`, `cd firmware && cargo check --release --target riscv32imac-unknown-none-elf --features esp32c6` OK both with the default `generated.rs` and with the `pulse_counter` fixture output. Scaffold in a temp copy of the repo: `new-component` for all four kinds, schema picked up after a rebuild with **no edit in `crates/`**, the generated firmware compiled after the one `pub mod` step (also re-run by the reviewer).
- **NOT verified (cannot run here):** the pulse counter on real hardware (PCNT counting, glitch filter timing, Hall/YF wiring, 5 V -> 3.3 V level shifter); the HA discovery of the new entities on a real broker; browser rendering of forms for the new schema (only the schema -> field model is tested). Still unverified from earlier tasks: Docker is not installed here (`docker build`, image, CI, real install on Home Assistant, `/data` without `noexec`, first-build time on aarch64, GHCR visibility; config.yaml has `image:` so the 0.3.0 tag must be built before pushing), DOM code of the UI, Web Serial flashing on a real C6, ESP32-S3 build, firmware Wi-Fi/MQTT on hardware, XIAO pinout drawing in a browser, LED polarity on hardware.
- Review: `addon-reviewer` run on task 10. Fixed: oversized HA discovery payload no longer aborts the MQTT session (entity is logged and skipped; `maxLength` on `id` 32 / `name` 64 / `icon` 64), glitch-filter APB clock (40 MHz on C6, 80 MHz on S3; schema max 25 us), PCNT unit is taken before slots are claimed, `max_instances: 4` enforced by the validator, `total` is `total_increasing` only if no edge decrements, counter uses free-running wrapping differences (no limits/clear), accuracy clamp 6, scaffold refuses bus/yaml_key clashes, a wrong `--root`, broken registries, and writes with `create_new`, `build.rs` no longer canonicalizes (UNC paths), tests normalise CRLF. **Left open (low):** (a) a validator that computes the exact discovery payload/topic length per entity (only length limits exist); (b) `shared_done` in codegen is keyed by module, so two modules that both share one peripheral would emit `p.PCNT` twice (add a check when a second PCNT user, e.g. HLW8012, is ported; it also needs a shared `runtime::pcnt` pool); (c) `extends`: two fragments listing the same key (first wins silently) and no check that `required` names exist after resolution; (d) `total` sub-sensor reuses the value's icon (ESPHome uses `mdi:pulse`); (e) `f32` total is exact only up to 2^24 pulses.
- Committed locally, **not pushed**.
- **Open risk from task 09 (unchanged):** the firmware does not drive the XIAO RF switch (GPIO3 low = on, GPIO14 low = built-in antenna), so Wi-Fi may be weak/absent on a real XIAO until a board-init step exists.

## Completed artifacts (task 10)
- Engine: `crates/builder-engine/build.rs` (embeds `schemas/{boards,components,common}/*.json`), `schema.rs` (`Registry.common`, `extends` resolution, `Firmware.shared_peripherals`, `Component.max_instances`), `codegen.rs` (`init_shared`, PascalCase of uppercase enums), `validate.rs` (`max_instances`), `scaffold.rs` + `templates/*.rs.tpl`, CLI `new-component <id> --kind <sensor|binary_sensor|switch|bus> [--root <dir>]`.
- Schemas: `schemas/common/{entity,sensor}.json`; the six existing components use `extends` (YAML behaviour unchanged, `valid_c6` golden file unchanged); new `schemas/components/pulse_counter.json`.
- Firmware: `runtime/entity.rs` shared registries `NUMERIC_SENSORS` / `BINARY_SENSORS` / `SWITCHES` (+ `Meta` with icon/accuracy/total, `describe_full`), `ha.rs` iterates only those (icon `ic`, `sug_dsp_prc`, `total_increasing`), `bme280`/`gpio/*` moved onto them, new `runtime/drivers/pulse_counter.rs`.
- Tests/fixtures: `tests/porting_kit.rs`, `tests/fixtures/pulse_counter_c6.{yaml,generated.rs}`, `ui/test/model.test.js` (resolves `extends` like the engine).
- Docs: `docs/PORTING.md`, `ARCHITECTURE.md` ("Component contract"), `README.md`, `CHANGELOG.md` 0.3.0, `config.yaml` 0.3.0, addon-check `reference.md` version, task spec `docs/tasks/16-xiao-full-pinout.md`.

## Decisions (task 10)
- **Component contract:** one schema + one firmware module; `extends: {fragment: [keys]}` copies property definitions from `schemas/common/` (component's own definition wins, `required` never inherited); the resolved schema is what validation, codegen and `GET /api/components` see. Details in `ARCHITECTURE.md`.
- **ESPHome naming, deliberate differences:** unit-suffixed integers instead of time strings (`update_interval_s`, `internal_filter_us`, `debounce_ms`), flat integer `pin` (+ flat `pull`), uppercase enum spelling only.
- **pulse_counter uses the hardware PCNT** (esp-hal 1.2.3 `esp_hal::pcnt`, `unstable` feature already on) rather than an edge-interrupt task: it counts without waking the CPU and has a glitch filter. One `Pcnt` is created in `init_shared(p.PCNT)` (new codegen key `firmware.shared_peripherals`), 4 units are handed out per instance (max 4). Flow conversion is not hard-coded (`unit_of_measurement`, later `filters`).
- **Shared entity registries** replace per-driver statics, so adding a component never edits `ha.rs`. Capacities: 32 numeric, 16 binary sensors, 16 switches.
- No new dependencies (a `build.rs` without build-dependencies; `cargo search` was used only to list driver crates in `docs/PORTING.md`, versions as of 2026-11-29, their no_std/async support is marked unverified).
- Encoding note: `ARCHITECTURE.md` still contains stray non-UTF-8 (cp1252) bytes; edit it only with byte-safe tools (Python on bytes), not Edit/Write.

## Known limitations / follow-ups (no task yet unless noted)
- XIAO drawing: no power pins and no extra pads -> task 16. On-board LED/BOOT GPIOs (15, 9) are not drawn.
- API has no auth; reachable by other add-ons on the hassio network. Documented in README.
- The last build ELF (with compiled-in credentials) stays in `/data/work/target`; excluded from backups only.
- Build timeout kills only `cargo`, not its children.
- CI rebuilds on any `esp_rs_builder/**` change (also docs).

## Environment notes / blockers
- `cargo` is not on the Git Bash PATH by default: `export PATH="$PATH:/c/Users/Dima/.cargo/bin"`. `espflash 4.7.0` is in `~/.cargo/bin`.
- Git Bash heredocs containing quotes/`'` can break the whole command; write helper scripts with the Write tool and run them.
- Checking the firmware with a fixture: copy its generated file over `firmware/src/generated.rs`, run `cargo check`, then `git checkout firmware/src/generated.rs`.
- Nothing is pushed (push needs explicit approval).

## Token / context assessment
- Task 11 (importing ESPHome schemas, UI stubs) starts from the component contract but touches a different area (importer, licence check, UI list); start a **new chat**; `CLAUDE.md`, `ARCHITECTURE.md`, this file and the task spec are enough.

## Prompt for next session
```
Work in esp_rs_builder/. Read esp_rs_builder/CLAUDE.md, ARCHITECTURE.md and HANDOFF.md. Tasks 01-10 are DONE. Execute docs/tasks/11-esphome-schema-import-and-stubs.md only (follow its Scope/Constraints/Verification; the licence check comes first; run cargo with ~/.cargo/bin on PATH; use the addon-check skill and the addon-reviewer subagent). When done, update 00-index.md and HANDOFF.md with the prompt for task 12.
```
