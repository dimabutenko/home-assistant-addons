# Changelog

## 0.1.1
- The sysrq fallback of the host guard never worked: `/proc/sysrq-trigger` is read-only even with protection mode off.
  It now mounts its own `/proc` (`SYS_ADMIN`, `apparmor: false`, no `full_access`) and syncs before rebooting.

## 0.1.0
- First version: Kroks modem data over MQTT discovery and the router watchdog heartbeat; Kroks and Keenetic config
  backups; re-provisioning of a factory-reset Kroks; Keenetic watchdog; host (disk / Home Assistant Core) guard.
- Router watchdog script and installer in `kroks/`.
