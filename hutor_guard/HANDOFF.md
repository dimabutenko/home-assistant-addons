# Hutor Guard handoff

Status: 0.1.0 released 2026-12-04, live checks on site in progress.

Decisions:
- `full_access: true`: only for the sysrq fallback of the host guard (works with protection mode off). `hassio_role:
  manager`: host reboot and Core restart. MQTT and Keenetic go through the Home Assistant API, so no credentials are stored.
- Standard library only. SSH key generated in `/data` (RSA, the router's dropbear has no ed25519).

Verification: `python tests/test_guard.py`.
