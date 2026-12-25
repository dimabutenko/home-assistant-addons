# Changelog

## 0.1.7

- The add-on's own log lines carry a level (`INFO`, `WARNING`, `ERROR`).

## 0.1.6

- Exits with code 0 on SIGTERM (stop / restart); before, the Supervisor saw exit 143 and warned.

## 0.1.5

- Base image python 3.13 on alpine 3.22 -> alpine 3.25 (same Python 3.13). No change to the code or options.

## 0.1.4
- New option `router_factory_reset` (default `false`): after a re-provisioning the router watchdog's `factory_enabled` is
  set from it. Before, the flag came from the restored copy, and a copy taken before the flag was turned on silently
  switched the factory-reset step off (seen after the live test).

## 0.1.3
- Re-provisioning never worked: the restore command sent an empty archive to the router (the whole command chain was in
  the background, so it read `/dev/null`). Found by a real factory reset. The archive is now checked before it is applied.

## 0.1.2
- Router watchdog: the router is never rebooted before 10 minutes offline, whatever the config says, and nothing is
  counted during the first 3 minutes after a boot. A 30 s test threshold had produced an endless reboot loop.

## 0.1.1
- The sysrq fallback of the host guard never worked: `/proc/sysrq-trigger` is read-only even with protection mode off.
  It now mounts its own `/proc` (`SYS_ADMIN`, `apparmor: false`, no `full_access`) and syncs before rebooting.

## 0.1.0
- First version: Kroks modem data over MQTT discovery and the router watchdog heartbeat; Kroks and Keenetic config
  backups; re-provisioning of a factory-reset Kroks; Keenetic watchdog; host (disk / Home Assistant Core) guard.
- Router watchdog script and installer in `kroks/`.
