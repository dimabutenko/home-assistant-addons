# Task index

Statuses: `TODO`, `IN_PROGRESS`, `DONE`, `BLOCKED`.

| # | Task | Status |
|---|------|--------|
| 01 | [Workspace and schemas](01-workspace-and-schemas.md) | DONE |
| 02 | [Builder validator](02-builder-validator.md) | DONE |
| 03 | [Builder codegen](03-builder-codegen.md) | DONE |
| 04 | [Firmware runtime: bus and HAL](04-firmware-runtime-bus-and-hal.md) | DONE |
| 05 | [Firmware: Wi-Fi, MQTT and HA discovery](05-firmware-net-and-ha.md) | DONE |
| 06 | [Builder server: REST + `/ws`](06-builder-server-ws.md) | DONE |
| 07 | [Web UI: schema forms, pinout, flasher](07-web-ui-schemas-and-serial.md) | DONE |
| 08 | [Add-on packaging: config.yaml, Dockerfile, ingress](08-addon-packaging.md) | DONE (image build not verified: no Docker here) |
| 09 | [Boards: chip vs board, XIAO ESP32-C6](09-boards-xiao-esp32c6.md) | DONE (pinout drawing and real XIAO flash not verified) |
| 10 | [Component porting kit (+ pulse_counter)](10-component-porting-kit.md) | DONE (pulse counter on hardware not verified) |
| 11 | [ESPHome schema import and stubs](11-esphome-schema-import-and-stubs.md) | DONE (UI list and Coverage not checked in a browser) |
| 12 | [Secrets backend: `!secret` + secrets.yaml](12-secrets-backend.md) | DONE (Docker image with /data/secrets.yaml not verified) |
| 13 | [YAML editor + Code/Split/Visual modes](13-yaml-editor-view-modes.md) | DONE (UI checked in headless Chrome only; Docker image not verified) |
| 14 | [Secrets UI: editor, autocomplete, pickers](14-secrets-ui.md) | DONE (checked in headless Chrome only; peer restriction not verified on a real HA) |
| 15 | [Filters, automations, templates: research and split](15-filters-and-automations.md) | DONE (refined into 15a-15e) |
| 15a | [Sensor filters: catalog, validator, codegen, firmware pipeline](15a-sensor-filters.md) | TODO (deferred by the user, 2026-11-30) |
| 15b | [Automations, host side: trigger/action/condition catalogs, validator, codegen](15b-automation-model.md) | TODO (deferred by the user, 2026-11-30) |
| 15c | [Automations, firmware side: runtime, `interval`, `on_boot`](15c-automation-runtime.md) | TODO (deferred by the user, 2026-11-30) |
| 15d | [Expressions: the safe `lambda` replacement](15d-expressions.md) | TODO (deferred by the user, 2026-11-30) |
| 15e | [UI for filters, automations, expressions (draft)](15e-filters-automations-ui-draft.md) | TODO (draft, deferred by the user, depends on 21-24) |
| 16 | [XIAO ESP32-C6: complete pinout (power pins, extra pads)](16-xiao-full-pinout.md) | DONE (v0.19.0; `fixed[]` + `pad` in the board schema, drawing in `web/` on the device page with 5V/GND/3V3; extra pads NOT drawn: positions unverified; cargo test/clippy, ng build/test run; no browser look) |
| 17 | [Saved devices, backend: device store in /data](17-device-store-backend.md) | DONE (v0.8.0; real /data volume and Docker not verified) |
| 18 | [Saved devices, UI (SUPERSEDED by 22-25)](18-device-list-ui.md) | DONE (superseded, not implemented) |
| 19 | [Build history and logs per device](19-build-history-and-logs.md) | DONE (v0.12.0; backend, API and API client; cargo test/clippy and ng build/test run; Docker and a real build not run) |
| 20 | [Device logs: serial monitor in the new UI](20-device-logs.md) | DONE (v0.17.0; ng build/test, cargo test and firmware `cargo check` run; real board, Docker and real ingress not verified) |
| 20b | [Network device logs over MQTT (draft)](20b-network-logs-draft.md) | TODO (draft, not prioritized) |
| 21 | [ESPHome Device Builder UI parity: research and decision](21-esphome-ui-parity-research.md) | DONE (docs/UI_PARITY.md; decision: Angular + Angular Material, structural copy) |
| 22 | [New UI 1: Angular + Material foundation, design rules, shell](22-ui-angular-foundation.md) | DONE (v0.9.0; Docker multi-stage build and real ingress not verified: no Docker here) |
| 23 | [New UI 2: Devices dashboard](23-ui-dashboard.md) | DONE (v0.10.0; checked with ng build/test and headless Chrome; Docker and real ingress not verified) |
| 24 | [New UI 3: Create-device wizard and board picker](24-ui-create-device-wizard.md) | DONE (v0.11.0; ng build/test, headless Chrome and cargo test/clippy run; Docker and real ingress not verified) |
| 25 | [New UI 4: device page, install, jobs, secrets, settings (split into 25a-25c)](25-ui-device-page-and-install.md) | SPLIT (25a-25c) |
| 25a | [New UI 4a: device page (YAML editor + forms, validate, save, diagnostics)](25a-device-page.md) | DONE (v0.13.0; ng build/test and headless Chrome run; Docker, real ingress and a human look not verified) |
| 25b | [New UI 4b: install and jobs dialog](25b-install-and-jobs.md) | DONE (v0.14.0; ng build/test and headless Chrome incl. one real local build run; Web Serial flashing, Docker and real ingress not verified) |
| 25c | [New UI 4c: secrets page and settings](25c-secrets-and-settings.md) | DONE (v0.15.0; ng build/test, headless Chrome and cargo test run; real ingress, Docker and a human look not verified) |
| 26 | [Remove the old ui/](26-remove-old-ui.md) | DONE (v0.16.0; new UI at `/`, `ui/` removed; cargo test/clippy, ng build/test and a headless Chrome load of `/` run; Docker, real ingress and a human look not verified) |
| 27 | [Implement the `status_led` component (replaces the LED switch workaround of the wizard)](27-status-led-component.md) | DONE (v0.18.0; cargo test/clippy, firmware `cargo check` for the C6 target, ng build/test run; no board, no Docker) |
