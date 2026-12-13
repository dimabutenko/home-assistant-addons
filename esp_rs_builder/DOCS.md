# ESP-RS Builder

> **MOTHBALLED (2026-12-06): this add-on is archived. No further work is planned; do not continue development.**

A Home Assistant add-on: a visual builder for smart-home firmware on **ESP32-C6 / ESP32-S3**, written in Rust + Embassy (`no_std`). Describe the device in the web UI (components, pins), the YAML is validated against the JSON schemas, compiled to Rust, built, and flashed from your browser.

## Usage
1. Install and start the add-on, open **ESP-RS Builder** from the sidebar (ingress).
2. Choose a board (ESP32-C6, ESP32-S3 or **Seeed XIAO ESP32-C6** with its `D0`..`D10` labels), add components (Wi-Fi, MQTT, I2C bus, GPIO switch/sensor, BME280, **pulse counter** for flow meters / Hall sensors, **status LED** that blinks by Wi-Fi / MQTT state), assign pins on the pinout (the device page draws the board with its power pins).
   Components shown greyed out with a "not implemented" badge are ESPHome components that are not ported yet (their option names are ready, the firmware is missing); they cannot be added. Search the list, and see the **Coverage** section for how many components are implemented.
3. Switch between **Code**, **Split** and **Visual** in the header: the YAML editor and the forms stay in sync (edit either one). A syntax error is shown at its line and the forms stay read-only until it is fixed; unknown keys are kept. Validation problems are marked in the code too.
4. Press **Build**; the log streams live. When it finishes, either **Flash** (Web Serial) or **Download .bin** (a merged image to write at offset `0x0`, e.g. with `espflash write-bin 0x0 firmware.bin`).

**Web interface.** Open the add-on from the Home Assistant sidebar (ingress). It has the **Devices dashboard** of your saved devices (cards / table, search, filters, rename, clone, validate, delete), the **Create device wizard** (board picker, name, Wi-Fi through secrets, import of a `.yaml`), the **device page** (YAML editor + schema-driven forms), **Install** (download the firmware or flash it from the browser) with build history, and the **Secrets** page.

## First run
- The first build downloads the firmware's Rust crates (the add-on needs internet access then) and compiles them: **several minutes**. The cargo registry and the build cache live in `/data` (`/data/cargo`, `/data/work`), so later builds are much faster and survive restarts.
- Only one build runs at a time. Builds of a saved device are kept (see *Build history*); other builds stay in memory and the last 5 are kept.

## Build history
- A build started for a saved device is remembered: the record (status, time, duration, firmware size, add-on version) and the full log live in `/data/builds/<device>/<build>/` (**included in add-on backups**), the firmware image in `/data/work/artifacts/` (**excluded from backups**). It survives a page reload and an add-on restart; a build that was running when the add-on stopped shows as *failed (interrupted)*.
- The last **10 builds per device** are kept, plus the newest successful one; the stored images are capped at **1 GiB** in total (oldest first, the newest successful image of each device stays). Deleting a device deletes its history.
- API: `GET /api/devices/<id>/builds`, `GET /api/jobs/<id>/log`, `GET /api/jobs/<id>/firmware.bin`, `DELETE /api/jobs/<id>`. Logs never contain secret values. The screens for it come with the new UI (device page).

## Flashing
- Flashing runs in **your browser** over Web Serial: use Chrome/Edge and open Home Assistant over **HTTPS** (or `localhost`) — Web Serial needs a secure context. Otherwise use **Download .bin** and flash it from a PC.
- The add-on has no access to USB devices and requests no extra privileges.
- **Logs** (dashboard menu and device page menu): shows what the running firmware prints, live, over Web Serial (the same USB cable and browser rules as flashing). Receive time, level colours, a level and a text filter, pause, clear and **Download .txt** (a local file). Nothing is sent to the device; the log is not stored by the add-on. Open it, press *Connect*, pick the board's port; press the board's reset button to see the boot lines. The firmware logs at `info` level and never prints Wi-Fi or MQTT passwords. Logs of an installed device over the network are not available yet.

## Secrets (`!secret`)
- Instead of typing a password into the YAML you can write `password: !secret wifi_password` (any scalar value works, like in ESPHome). The values live in `/data/secrets.yaml`, a flat `name: value` file with string values only (names `A-Z a-z 0-9 _`; quote numbers). It is created empty on first start and is **included in add-on backups** (only `/data/work` and `/data/cargo` are excluded).
- **Secrets button** (header): opens the editor. Values are shown masked; *Add secret* stores one name/value quickly, *Show values* reveals the raw `name: value` file for editing and *Save* validates and stores it (unsaved changes are flagged). Values are kept in the browser only while the dialog is open.
- In the **code editor** typing `!secret ` offers the stored names (and `!` offers the tag); an unknown name is marked as an error. In the **forms**, password-type fields have a *use secret...* picker (existing names or *new secret...* inline); a literal value gets a one-click **Move to secrets** (stores it as `<component>_<field>` and writes `!secret` instead). Names and `!secret name` are not sensitive and are shown as written.
- The same data is reachable through the API: `GET /api/secrets` lists names only, `PUT|DELETE /api/secrets/<name>` change one secret (body = value, max 4 KiB), `GET|PUT /api/secrets/file` read or replace the whole file. The raw-file read is the only place values are returned (`/api/generate` shows `<secret>` instead). Values must not contain newlines. The API only answers the Home Assistant Supervisor (ingress and watchdog): other containers on the internal network get HTTP 403.
- Validation, generation and builds read the file on the server; secrets are never sent in a request body, never logged and never quoted in validation messages. The compiled firmware still contains the real values (see Limits).
- **Saved devices** live in `/data/devices` (`<id>.yaml`, one file per device, written atomically, **included in add-on backups**). The server stores the text exactly as saved, even half-done drafts. A literal password typed into a device is stored in plain text there: use `!secret`. API: `GET /api/devices`, `GET|PUT|DELETE /api/devices/<id>`, `POST /api/devices/<id>/rename|clone` (body `{"to": "<new id>"}`); ids are `a-z 0-9 -`, at most 63 characters; at most 200 devices and 8 MiB. The web UI for it comes with the new interface.
- Not covered: encryption at rest (the file is plain text, mode `0600`), rotation, per-device secrets.

## Limits
- Supported boards: bare **ESP32-C6**, bare **ESP32-S3**, **Seeed XIAO ESP32-C6** (only the broken-out pins are accepted; on-board LED GPIO15 gives a warning, the RF-switch pins GPIO3/GPIO14 are refused). The XIAO board builds as an ESP32-C6 but was not flashed on real hardware. The firmware does not yet drive the XIAO RF switch (GPIO3 low = on, GPIO14 low = built-in antenna), so Wi-Fi may be weak or absent on that board until a later task adds board init.
- Only **ESP32-C6** is a verified target. ESP32-S3 needs the Xtensa toolchain (`espup`), which is not in the image, so S3 builds fail.
- Secrets (Wi-Fi/MQTT passwords) are compiled into the firmware you build. They are kept out of the build log, but the last build's firmware and job files stay under `/data/work` (excluded from backups; wiped job folders on restart, the cargo target cache is not).
- The API has no login of its own; instead the server accepts only the Supervisor's address (`BUILDER_ALLOWED_PEERS=172.30.32.2`, the fixed Supervisor IP), so everything reaches it through Home Assistant's ingress (which already requires a logged-in HA user). Not verified on a real Home Assistant yet.
- The first build is memory hungry (fat LTO); cargo is limited to 2 parallel jobs. On a 2 GB host it may run out of memory or time (30-minute limit).

- The ESPHome stub schemas contain only option names, types and defaults taken from ESPHome's published language schema (generated from ESPHome's MIT-licensed Python code); no ESPHome documentation text. See `NOTICE`.

See `ARCHITECTURE.md` and `docs/tasks/00-index.md` in the source repository for the design. Host CLI (from this folder): `cargo run -p builder-engine -- validate <config.yaml>` and `-- generate <config.yaml>`.
