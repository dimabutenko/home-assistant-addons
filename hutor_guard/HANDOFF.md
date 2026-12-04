# Hutor Guard handoff

Status: 0.1.1 released 2026-12-04, live checks on site in progress.

Decisions:
- `SYS_ADMIN` + `apparmor: false`: only for the sysrq fallback (own `/proc` mount; works with protection mode on).
  `hassio_role:
  manager`: host reboot and Core restart. MQTT and Keenetic go through the Home Assistant API, so no credentials are stored.
- Standard library only. SSH key generated in `/data` (RSA, the router's dropbear has no ed25519).

Verification: `python tests/test_guard.py`.
