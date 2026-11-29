# HANDOFF

## Status
- **Tasks 01-11 DONE.** 11 = ESPHome schema import + stubs. Version 0.4.0. **Tasks 12-16 are specified (TODO)**, order: 12 `!secret` backend -> 13 YAML editor with Code/Split/Visual modes (own CodeMirror 6) -> 14 secrets UI; 15 = filters/automations draft (not prioritized); 16 = complete XIAO ESP32-C6 pinout drawing (needs sourced research first).
- Verified in task 11 (PowerShell/Git Bash with `~/.cargo/bin` on PATH): `cargo test --workspace` all pass (new `tests/esphome_import.rs`: 15 tests; server `api.rs` extended), `cargo clippy --workspace --all-targets` clean, `cd ui && node --test test/` 16 pass and `node --check` on all `.js`, `addon-check` (manifest, version 0.4.0 = CHANGELOG, Dockerfile COPY paths, CI path filter). The importer was run against the real ESPHome `schema.zip` of release 2026.11.1 (downloaded with `gh`), producing the 23 committed stubs; `docs/esphome-seed.sh` reproduces them.
- **NOT verified (cannot run here):** the UI in a browser (greyed stub list, search, Coverage table, one card per platform after the `matches` fix: only unit-tested pure logic); Docker (`docker build`, image, CI, install on Home Assistant, GHCR; `config.yaml` has `image:` so the 0.4.0 tag must be built before pushing); `esphome-seed.sh` was run through the engine binary with a `BUILDER_ENGINE` override, not through `cargo run`. Still unverified from earlier tasks: pulse counter on hardware, HA discovery of its entities on a real broker, Web Serial flashing on a real C6, ESP32-S3 build, firmware Wi-Fi/MQTT on hardware, XIAO pinout drawing in a browser, LED polarity.
- Review: `addon-reviewer` run on task 11. **Fixed after the review:** (1) UI drew one card per component sharing a YAML key (17 cards for one BME280 entry, edits and Remove hit the wrong entry); now `matches(comp, cfg)` in `ui/lib/model.js` attributes entries by `platform` in `renderCards`, `usedPins`, `idsOf` (a bug from 0.3.0 that the stubs made severe); (2) `NOTICE` is copied into the image; (3) importer: ids/names must be valid Rust identifiers, a re-import never replaces a stub of another yaml key/platform, atomic write (temp + rename), a flag without a value is an error; (4) loader: duplicate component id is an error, no panic on a non-object schema; (5) docs (PORTING step 2, README licence wording, kinds note). **Left open (low):** `--kind` accepts any string (documented, not validated); the stub `kind` values `platform`/`output`/`time` are only used for grouping.
- Committed locally, **not pushed**.
- **Open risk from task 09 (unchanged):** the firmware does not drive the XIAO RF switch (GPIO3 low = on, GPIO14 low = built-in antenna), so Wi-Fi may be weak/absent on a real XIAO until a board-init step exists.

## Completed artifacts (task 11)
- Engine: `crates/builder-engine/src/esphome_import.rs` (+ CLI `import-esphome`, `main.rs`), `schema.rs` (`Component.status`, `is_stub()`, load rules: `ready` needs `firmware`, `stub` must not have one, duplicate ids refused, `raw.status` always set), `validate.rs` (`component "<id>" is not implemented yet`), `codegen.rs` (stub guard), `error.rs` (`Import`).
- Schemas: 23 stubs in `schemas/components/` (`uart`, `spi`, `one_wire`, `ads1115`, `ads1115_sensor`, `status_led`, `interval`, `dht`, `dallas_temp`, `aht10`, `sht3xd`, `sht4x`, `scd4x`, `bh1750`, `ina219`, `adc`, `hx711`, `hlw8012`, `ntc`, `max31855`, `pmsx003`, `ledc`, `sntp`); each has `status`, `firmware: null`, `x-esphome-source`, `x-esphome-unsupported`.
- Tests/fixtures: `crates/builder-engine/tests/esphome_import.rs`, `tests/fixtures/esphome/{dht,ads1115,interval,spi,dallas_temp}.json` (upstream structure with all `docs` stripped) + `dht.stub.json` golden; `crates/builder-server/tests/api.rs`; `ui/test/model.test.js`.
- UI: `ui/lib/model.js` (`isStub`, `catalog`, `coverage`, `matches`), `ui/app.js` (searchable list with badges, Coverage), `index.html`, `style.css`.
- Docs: `docs/ESPHOME_IMPORT.md` (licence decision, usage, mapping rules, seed list), `docs/esphome-seed.sh`, `NOTICE`, `docs/PORTING.md` (stub -> real), `ARCHITECTURE.md` ("ESPHome stubs"), `README.md`, `CHANGELOG.md` 0.4.0, `config.yaml` 0.4.0, `Dockerfile` (`COPY NOTICE`), addon-check `reference.md` version.

## Decisions (task 11)
- **Licence:** read the real LICENSE files on 2026-11-29: `esphome-schema` Apache-2.0 (only actions), ESPHome Python/data MIT (C++ GPLv3), but the published schema merges `docs` text from `esphome.io` which is **CC BY-NC-SA 4.0**. Stubs are committed; they hold structure only (names, types, enums, defaults, pin modes), the importer drops all `docs`, never writes `description`, fixtures are stripped, tests guard it; MIT notice in `NOTICE`. This is an engineering reading, not legal advice (recorded in `docs/ESPHOME_IMPORT.md`).
- **Importer = part of `builder-engine`** (CLI `import-esphome`), no Python, no network, no new dependency; input is an unpacked `schema.zip` on disk. Seed script instead of a manifest file.
- **Stub contract:** `"status": "stub"` + `"firmware": null`; stubs validate their own shape, but the validator reports `component "<id>" is not implemented yet`, so no model/codegen/build; flipping = delete `status`, add `firmware` (the loader enforces the pair).
- **UI list** replaced the `<select>` by a searchable list (Add button for ported, greyed badge for stubs); Coverage counts per `kind`.
- ESPHome mapping differences stay as in the component contract (unit-suffixed durations, flat integer pins); anything unmapped is in `x-esphome-unsupported`, identical messages grouped.
- Encoding note: `ARCHITECTURE.md` still contains stray cp1252 bytes and CRLF line endings; edit it only with byte-safe tools (Python on bytes, re-normalise to CRLF), not Edit/Write. The Bash guard hook blocks commands whose text looks like a secrets-file name (e.g. `f.key`): use the Edit tool for such code.

## Known limitations / follow-ups (no task yet unless noted)
- Stubs are shape-only: `state_class`, `filters`, `on_*`, `!lambda`, `never` intervals are rejected by `additionalProperties: false` until ported (task 15 for filters/automations).
- XIAO drawing: no power pins and no extra pads -> task 16.
- API has no auth; reachable by other add-ons on the hassio network. Documented in README.
- The last build ELF (with compiled-in credentials) stays in `/data/work/target`; excluded from backups only.
- Build timeout kills only `cargo`, not its children. CI rebuilds on any `esp_rs_builder/**` change (also docs).
- From task 10, still open (low): exact HA discovery payload length check; `shared_done` per module for a second PCNT user; `extends` edge cases; `total` sub-sensor icon; `f32` total precision.

## Environment notes / blockers
- `cargo` is not on the Git Bash PATH by default: `export PATH="$PATH:/c/Users/Dima/.cargo/bin"`. `espflash 4.7.0` is in `~/.cargo/bin`.
- Git Bash heredocs containing quotes can break the whole command; write helper scripts with the Write tool and run them.
- Checking the firmware with a fixture: copy its generated file over `firmware/src/generated.rs`, run `cargo check`, then `git checkout firmware/src/generated.rs` (firmware was not touched in task 11).
- Nothing is pushed (push needs explicit approval).

## Token / context assessment
- Task 12 (`!secret` backend in the engine/server) is a different area from task 11 (importer + UI list); start a **new chat**; `CLAUDE.md`, `ARCHITECTURE.md`, this file and the task spec are enough.

## Prompt for next session
```
Work in esp_rs_builder/. Read esp_rs_builder/CLAUDE.md, ARCHITECTURE.md and HANDOFF.md. Tasks 01-11 are DONE. Execute docs/tasks/12-secrets-backend.md only (follow its Scope/Constraints/Verification; run cargo with ~/.cargo/bin on PATH; use the addon-check skill and the addon-reviewer subagent). When done, update 00-index.md and HANDOFF.md with the prompt for task 13.
```
