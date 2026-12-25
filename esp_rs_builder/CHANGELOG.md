# Changelog

## 0.19.2

- The add-on's own log lines carry a level (`INFO`, `WARNING`, `ERROR`).

## 0.19.1

- Base images: rust 1.100.0 -> 1.100.1, node 24.22.3 -> 24.24.0 (patch releases). No other change.

## 0.19.0
- **Board pinout drawing** on the device page (board card, shown when no tile is selected): the board's GPIO pins with their silkscreen labels and GPIO numbers, plus the **5V / GND / 3V3 power pins** of the XIAO ESP32-C6 (not assignable), and a legend. New optional board key `fixed[]` (non-GPIO pins) and pin flag `pad` (validator warning "needs soldering").
- The extra pads of the XIAO (JTAG test points, battery pads, U.FL) are **not drawn**: their position on the board could not be confirmed from the wiki or the schematic.
- No dependency or privilege change.

## 0.18.0
- **`status_led` is a real component.** An indicator LED that the firmware drives by itself, like in ESPHome: a short pulse every 1.5 s while Wi-Fi has no address or the MQTT session is down, a fast blink when Wi-Fi cannot start at all (bad radio / SSID or password length), off when all is well. YAML: `status_led:` with `pin:` and optional `inverted: true` (active-low LED); no `id`, no entity in Home Assistant. The pin check does not warn about the board's own LED (that is the intended place).
- The *Create device* wizard now writes `status_led` on the board's user LED instead of a GPIO switch named *User LED*. Existing devices are not changed.
- Codegen: a singleton component without an `id` can now be a plain task. No dependency or privilege change. Not tried on a real board (the blink pattern was not seen).

## 0.17.0
- **Device logs.** New *Logs* entry in the dashboard menu and the device page menu: a live view of what the firmware prints over Web Serial (receive time, level colours, level and text filter, pause, clear, **Download .txt**; reconnects after a device reset; sends nothing to the board).
- **Firmware fix:** the log was never switched on, so `log::info!/warn!/error!` lines were dropped and only panics were printed. Firmware now calls `esp_println::logger::init_logger(Info)` first in `main`. Rebuild and re-flash a device to get its log.
- The UI warning budget of the initial bundle was raised from 800 kB to 850 kB.
- No server, dependency or privilege change.

## 0.16.0
- **The new web UI is now the only UI and is served at the add-on's root** (no more `/new/` prefix; `/new/...` is a 404). The old single-page UI (`ui/`, with its vendored CodeMirror and esptool-js bundles) is removed together with the `BUILDER_UI_DIR` setting. Open the add-on from the Home Assistant sidebar as before.
- Lost with the old UI: the SVG pinout drawing (it was not rebuilt in the new UI).
- No dependency or privilege change.

## 0.15.0
- **New web UI (`/new/`): secrets page and settings.** `#/secrets` (menu *Secrets*) shows the stored secret names and the `secrets.yaml` file masked (names and comments visible, values as dots); you can add or replace a secret (a taken name asks first), delete one (confirmed), and use *Show values* to edit and save the raw file (the server checks it; unsaved edits block add / delete and ask before you leave). The file is only editable after it was read successfully.
- The device page's secret picker now has *new secret...* (name suggested, value masked, an existing name is refused) and *Move to secrets* for a literal value (stores it, then writes `!secret name`).
- *Settings* gained the default layout of the device page (Form / Split / YAML, kept in this browser; `?layout=` in the address still wins) and a link to the Secrets page.
- No server, dependency or privilege change.

## 0.14.0
- **New web UI (`/new/`): install and build.** The device page has *Build*, *Install* and a *More* menu (*Build history*, *Download firmware*); the dashboard cards and menus have *Install*, *Build*, *Download firmware* and *Build history*. *Install* offers *Download firmware* or *Plug into this computer* (flash from the browser with Web Serial; Chrome or Edge over HTTPS or localhost). The build window shows the live log in colour, the result with Download / Flash, and the device's build history (view the log, download the image, delete a build). A configuration with errors is reported with its list of problems and is not built; a second build while one runs is refused with a message. A running build cannot be cancelled.
- The device page builds the text in the editor, including changes that are not saved yet (the window says so).
- Build-time only: `esptool-js` 0.7.1 from npm (the version of the old vendored copy), loaded only when flashing. No server or privilege change.

## 0.13.0
- **New web UI (`/new/`): the device page.** Open a saved device at `#/device/<name>` (the dashboard's *Edit* button and the Create device wizard lead there): a YAML editor (CodeMirror 6: highlighting, error and warning markers from the validator, `!secret` completion), a navigator of the components found in the YAML (Core configuration / Components grouped by kind / Automations placeholder, with error badges and a filter), forms generated from the component schemas (text, numbers, switches, lists, board pins, ids of other components, secrets with a "use secret" picker), *Add component* and *Delete section*, three layouts (components only / split / YAML only), *Validate*, *Save* (`Ctrl+S`), and a prompt before leaving with unsaved changes or overwriting a device saved from another tab.
- Editing in a form rewrites the YAML (comments and key order are not kept); editing the YAML text never touches your comments. A YAML syntax error locks the forms until it parses.
- The wizard now opens the new device directly instead of showing a dialog.
- Build-time only: CodeMirror 6 packages from npm (same versions as the old vendored bundle). No server or privilege change.

## 0.12.0
- **Build history and logs per device.** A build started for a saved device (`POST /api/build?device=<id>`) is now remembered: its record (status, start, duration, firmware size, board, add-on version) and its full redacted log are kept per device in `/data/builds` (included in backups), and the firmware image in `/data/work/artifacts` (excluded from backups). The last 10 builds of each device are kept, plus the newest successful one; stored images are capped at 1 GiB in total (oldest first). Builds that were running when the add-on stopped show as failed (interrupted). Reloading or restarting no longer loses the log or the firmware of a finished build.
- New API: `GET /api/devices/{id}/builds`, `GET /api/jobs/{id}/log`, `DELETE /api/jobs/{id}`; `GET /api/jobs/{id}` and `firmware.bin` also work for stored builds, the build WebSocket replays the stored log, and the device list now fills `last_build`. Deleting a device deletes its history; renaming it carries the history over. New env `BUILDER_BUILDS_DIR` and `BUILDER_ARTIFACTS_DIR` (set in the image). The failure line of a build is now redacted like the rest of the log. The screens that show the history come with the new UI (device page and jobs dialog); the existing UI at `/` is unchanged.

## 0.11.0
- **New web UI (`/new/`): the Create device wizard.** **Create device** now opens a guided flow at `#/new`: choose *Create new project* or import a `.yaml` file (picker or drag and drop), pick a board in a searchable board picker (chip-family filter, Featured and Other boards, tags, More info), name the device (live check against your devices), and optionally set up Wi-Fi. Wi-Fi credentials are saved as secrets (`wifi_ssid` / `wifi_password`, never overwriting existing secrets) and the device file only holds `!secret` references. A board with a user LED gets a GPIO switch for it. The existing UI at `/` is unchanged.
- Board schemas accept the optional keys `featured`, `tags`, `image` and `url` (checked on load and served by `GET /api/boards`); XIAO ESP32-C6 is featured.

## 0.10.0
- **New web UI (`/new/`): the Devices dashboard.** Your saved devices as cards or a table with search, filters (build state, board), sortable columns, Select multiple with bulk delete, and per-device actions: Edit, Download YAML, Rename, Clone, Validate, Delete. The status pill shows the build state (Never built / Building / Built / Build failed; there is no online/offline state). **Create device** opens a small name + board dialog until the full wizard arrives. View, search, sort and filters are kept in the address (`#/?view=table&q=...`); the list refreshes when the window gets focus and after each action. The existing UI at `/` is unchanged; the server is unchanged.
## 0.9.0
- **New web UI, preview at `/new/` (foundation only).** An Angular + Angular Material application with the app shell: app bar, routes (`#/`, `#/device/<id>`, `#/new`, `#/secrets`; the screens themselves come in the next releases), theme setting (dark / light / system), About dialog with the add-on version, shared look rules (one size scale, borderless icon buttons, taller dialog titles). The existing UI at `/` is unchanged. `#/kit` shows the shared pieces.
- New `GET /api/info` (name and add-on version); new env `BUILDER_WEB_DIR` and `BUILDER_VERSION` (set in the image). The image gains a Node build stage; the running add-on still has no Node.

## 0.8.0
- **Saved devices, backend (no UI yet).** The server keeps one YAML file per device in `/data/devices` (included in add-on backups): `GET /api/devices` (id, name, board, board label, modified, parse-error flag), `GET|PUT|DELETE /api/devices/{id}`, `POST /api/devices/{id}/rename` and `/clone`. Drafts that do not validate or parse are stored as typed; writes are atomic; at most 200 devices / 8 MiB; ids are `a-z 0-9 -` (max 63). New env `BUILDER_DEVICES_DIR` (set in the image).
## 0.7.0
- **Secrets UI.** A **Secrets** button opens an editor: quick add (name + value), a masked view of the stored file, *Show values* to edit the raw `name: value` file and save it (validated by the server, unsaved-changes warning). Values live in the browser only while the dialog is open.
- `!secret ` autocomplete in the code editor offers the stored names; a password-type form field has a *use secret...* picker (existing names or a new one created inline) with a chip and *Clear*; a literal value gets **Move to secrets**. Unknown names are marked as errors.
- **API restricted to the Supervisor.** The server now answers only the addresses in `BUILDER_ALLOWED_PEERS` (the image sets the Supervisor's `172.30.32.2`); other containers on the add-on network get HTTP 403, so they can no longer read the secrets. Unset = no restriction (local development).
## 0.6.0
- YAML code editor (CodeMirror 6, vendored, no build step) next to the forms, with three view modes in the header: **Code**, **Split** (default) and **Visual**; the choice is remembered in the browser. The YAML text is the source of truth: typing updates the forms and the pinout, a form change rewrites the text (comments and ordering are replaced when a form changes something). Unknown keys and components are kept and shown, never dropped.
- If the YAML does not parse, the error is shown under the editor and as a marker at its line, the forms become read-only (the last valid configuration stays) and Build is disabled. Validation problems are marked in the code at the line of their path (the same messages as in the forms).
- New `POST /api/parse`: YAML text -> config JSON, or `422 {error: {message, line, column}}`. `!secret name` is returned as `{"$secret": "name"}` and written back as `!secret name`; no secret value is read or returned. A secret reference in a text field shows as `!secret name`.
- The separate YAML preview is gone (the editor replaces it). Note that a literal password typed into a field is now visible in the editor: use `!secret`.
## 0.5.0
- Secrets backend (no UI yet): a device YAML can use `!secret <name>` for any scalar, like ESPHome. Values come from `/data/secrets.yaml` (a flat `name: value` map, created empty on first start, mode `0600`, written atomically, included in add-on backups). Validation, code generation and the build use the real values; they are never logged, never part of validation messages and redacted from the build log. An unknown name is a validation error at the path.
- New API: `GET /api/secrets` (names only), `PUT|DELETE /api/secrets/{name}`, `GET|PUT /api/secrets/file` (raw text, the only place values are returned; PUT validates it). Builds read the secrets from the store, never from the request.
- New env `BUILDER_SECRETS_FILE` (set in the image; also honoured by the `builder-engine` CLI).

## 0.4.0
- ESPHome component stubs: 23 popular ESPHome components (`dht`, `dallas_temp`, `aht10`, `sht3xd`, `sht4x`, `scd4x`, `bh1750`, `ads1115`, `ina219`, `adc`, `hx711`, `hlw8012`, `ntc`, `max31855`, `pmsx003`, `ledc`, `sntp`, `uart`, `spi`, `one_wire`, `status_led`, `interval`, ...) are listed in the UI greyed out with a "not implemented" badge. They carry the ESPHome option names, but a config that uses one is an error (`component "dht" is not implemented yet`) and never builds.
- The component list is searchable; a **Coverage** section shows ported vs. stub components per kind.
- `GET /api/components` now includes `status` (`ready` or `stub`).
- `builder-engine import-esphome` (developer tool, no network access) converts ESPHome's published language schema into stubs. Only structure is imported; ESPHome documentation text is never copied (licence notes in `NOTICE` and `docs/ESPHOME_IMPORT.md`). Component schemas can now carry `"status": "stub"` and `"firmware": null`; a ready component must have a `firmware` block.

## 0.3.0
- Component porting kit: a component is one schema file + one firmware module. Shared options (`id`, `name`, `icon`, `device_class`, `unit_of_measurement`, `accuracy_decimals`, `update_interval_s`) live in `schemas/common/` and are pulled in with `extends`; schema files are embedded automatically (no engine edit); entities register in shared registries (no HA link edit).
- `builder-engine new-component <id> --kind <sensor|binary_sensor|switch|bus>` scaffolds the schema and a firmware skeleton; `docs/PORTING.md` describes the ESPHome -> Rust porting recipe.
- New component `sensor: platform: pulse_counter` (ESPHome semantics: pulses/min, `count_mode`, `internal_filter_us`, optional `total`) on the hardware pulse counter; up to 4 per device. Not verified on hardware.
- Home Assistant discovery now carries `icon`, `suggested_display_precision` and `total_increasing` for counters.

## 0.2.0
- Boards are separate from chips: board schemas can inherit a chip (`chip_base`) and list only broken-out pins with labels, on-board pins and reserved pins.
- New board: Seeed XIAO ESP32-C6 (`D0`..`D10`, user LED, BOOT, RF-switch pins refused). The pinout drawing shows `D4` + GPIO number labels; YAML still stores GPIO numbers.

## 0.1.1
- aarch64 only; CI builds natively on an ARM runner (no QEMU); espflash 4.7.0 is the official release binary (SHA256-pinned) instead of a source build.

## 0.1.0
- Add-on packaging: multi-stage image (Debian bookworm) with `builder-server`, the web UI, schemas, firmware sources, a Rust toolchain with the `riscv32imac-unknown-none-elf` target and `espflash` 4.7.0.
- Ingress panel; build cache and cargo registry persist under `/data`; no extra privileges.
- Cargo limited to 2 parallel jobs; `/data/work` and `/data/cargo` are excluded from backups.
- CI workflow publishes the image to ghcr.io (amd64 + arm64).

## 0.0.1
- Skeleton: schemas, config validator and Rust code generator (CLI only); the add-on server is a stub.
