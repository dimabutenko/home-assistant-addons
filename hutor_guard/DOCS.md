# Hutor Guard

Self-recovery of a remote site: a Kroks LTE router (OpenWrt based) -> Keenetic -> Raspberry Pi with Home Assistant.
Nothing on site can be relied on, so every part acts on its own. Each acting part has a mode: `off`, `dry_run` (only
logs what it would do) or `on`.

## What it does
- **Modem data**: reads the Kroks every `poll_seconds` and publishes operator, technology, temperature, RSRP, RSRQ, SINR
  and signal quality through MQTT discovery. The same session writes the watchdog heartbeat to the router.
- **Backups**: Kroks (`sysupgrade -b`) and Keenetic (`show running-config`) every `backup_hours` into
  `/share/hutor_guard/backups`. They contain secrets. A Kroks copy is `good` (restorable) only if it was taken while the
  router had internet and it still contains this add-on's public key.
- **Re-provisioning** (`reprovision`): the Kroks does not answer for `unreachable_minutes` and a factory-default
  `kroks,kndrt31r33` answers at `kroks_factory_host` -> restore the newest good copy (same firmware revision only) and
  reinstall the router watchdog. At most 2 tries a day. After the restore the router's `factory_enabled` is set from
  `router_factory_reset` (default `false`), because the restored copy may be older than the last change of that flag.
- **Keenetic watchdog** (`keenetic_watchdog`): no `internet_probes` answer for `keenetic_minutes` while the Kroks reports
  online -> reboot Keenetic through the `keenetic_api` integration. At least 6 h apart, 3 a day.
- **Host guard** (`pi_guard`): no disk write for `disk_reboot_minutes` -> reboot the host; Home Assistant Core down for
  `core_restart_minutes` -> restart it, for `core_reboot_minutes` -> reboot the host. If the Supervisor cannot reboot, it
  uses sysrq through its own `/proc` mount (`SYS_ADMIN`).

## Router watchdog (`kroks/`)
Installed on the router as `/usr/sbin/hutor-watchdog` (copy the folder to the router and run `install.sh`; the add-on
does it itself after a restore). Config `/etc/config/hutor-watchdog`, log `/etc/hutor-watchdog/log`, syslog tag
`hutor-watchdog`. Offline = every ping and HTTP target fails. Steps: 10 min restart the mobile interface; 15 min reset
the modem and its services; 22 min power-cycle the modem; 28 min reboot the SIM injector; 35 min reboot the router (then
60/120/240/360 min). From the third reboot it restores the known-good config (saved after 6 h online) when the current
one differs. No config can make it reboot before 10 minutes offline, and the first 3 minutes after a boot are not counted.
The factory reset (`factory_enabled`) also needs a fresh heartbeat with `armed`, which this add-on writes
only when `reprovision` is `on` and a good copy exists.

## Options

| Option | Default | Meaning |
|---|---|---|
| `kroks_host` | `192.168.2.1` | Address of the configured Kroks router |
| `kroks_factory_host` | `192.168.1.1` | Address of a factory-default Kroks |
| `keenetic_entry_id` | empty | Config entry of the `keenetic_api` integration |
| `poll_seconds` | `60` | How often the modem is read (30 to 600) |
| `backup_hours` | `6` | Hours between router backups (1 to 168) |
| `reprovision` | `dry_run` | Restore of a reset Kroks: `off`, `dry_run`, `on` |
| `router_factory_reset` | `false` | Value of `factory_enabled` set on the router after a restore |
| `keenetic_watchdog` | `dry_run` | Reboot of Keenetic: `off`, `dry_run`, `on` |
| `pi_guard` | `dry_run` | Host watchdog: `off`, `dry_run`, `on` |
| `internet_probes` | three `host:443` | Addresses that decide whether the internet works |
| `unreachable_minutes` | `10` | Silence of the Kroks before a restore is considered |
| `keenetic_minutes` | `15` | Time without internet before Keenetic is rebooted |
| `disk_reboot_minutes` | `5` | Time without a disk write before the host is rebooted |
| `core_restart_minutes` | `30` | Time Home Assistant Core is down before it is restarted |
| `core_reboot_minutes` | `60` | Time Home Assistant Core is down before the host is rebooted |

## Setup
1. Install, set `keenetic_entry_id` (config entry of `keenetic_api`), start.
2. Add the public key printed in the log to the router's `/etc/dropbear/authorized_keys` (RSA; dropbear).
3. Install the router watchdog (see above).

Reinstalling the add-on creates a new key. Test: `python tests/test_guard.py`.
