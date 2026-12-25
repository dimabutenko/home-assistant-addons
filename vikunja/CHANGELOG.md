# Changelog

## 0.2.4

- No more nginx warnings "buffered to a temporary file" on large task requests and responses.

## 0.2.3

- The add-on's own log lines carry a level (`INFO`, `WARNING`, `ERROR`).

## 0.2.2
- The API listener port `8100` can be published to the host: optional `ports` entry, disabled by default; enable it and choose the host port in the add-on Network tab. No change to what the listener accepts.

## 0.2.1
- Image is built for aarch64 only (amd64 dropped).

## 0.2.0
- Internal API listener on port 8100 (add-on network only, no published port) for other add-ons and Home Assistant: accepts only Vikunja API tokens (`Authorization: Bearer tk_...`) on `/api/v1/` and `/api/v2/`; login, registration, token management, password reset and websocket are refused there.

## 0.1.0
- First version: Vikunja v2.9.1 behind Home Assistant ingress (sub-path rewrite in nginx).
- Automatic sign-in as one generated user; option `autologin` switches it off (normal login, registration open).
- All data in `/data` (SQLite database, files, generated secret and credentials).
