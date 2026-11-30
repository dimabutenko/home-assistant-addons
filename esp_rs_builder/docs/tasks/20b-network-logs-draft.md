# 20b — Network device logs over MQTT (draft, not prioritized)

> Split out of task 20 (research recorded there). Depends on 20 (the logs dialog and the logger init).

## Goal
See the log of an installed device (no USB cable) in the same logs dialog.

## Scope (to be refined into several tasks before any work)
- Firmware: a `log::Log` implementation that formats a record into a static ring buffer (no allocation, drops the oldest line when full, never blocks the radio or MQTT tasks) and an MQTT task publishing to `<device>/log`; level threshold from the YAML or a fixed `info`.
- Server: an MQTT client relaying `<device>/log` to the UI over the existing WebSocket; broker settings in the add-on options (`config.yaml` schema entry; password never in the repository or in logs).
- UI: a source switch in the logs dialog (USB / network).
- Open questions: reuse of the HA broker settings the firmware already has; retained messages; a log rate limit; redaction of values.

## Verification / DoD
- To be written when the task is refined. Needs hardware and a broker; report that honestly.
