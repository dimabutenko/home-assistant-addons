# Hutor Guard handoff

Status: 0.1.3 live on the remote site since 2026-12-04, tested there: factory reset with re-provisioning, Keenetic reboot,
Core restart, host reboot on a simulated disk failure. Not tested: the sysrq reboot itself, host reboot because Core
stays down, a real disk fault.
0.1.4 (2026-12-04): `router_factory_reset` sets the router's `factory_enabled` after a re-provisioning; covered by the
unit test, not by a real re-provisioning. On the site the option is `true`.

Decisions:
- `SYS_ADMIN` + `apparmor: false`: only for the sysrq fallback (own `/proc` mount; works with protection mode on).
  `hassio_role:
  manager`: host reboot and Core restart. MQTT and Keenetic go through the Home Assistant API, so no credentials are stored.
- Standard library only. SSH key generated in `/data` (RSA, the router's dropbear has no ed25519).

Verification: `python tests/test_guard.py`.
