# Handoff 2026-12-07

- Status: 0.1.0 written and tested on a PC (see README). Not committed, not pushed, not installed on Home.
- Restore bundle (secrets, outside the repo): `%USERPROFILE%\backups\hutor\matter_thread_hutor-restore.tar.gz`.
- PC stand-in containers (stopped, keep stopped while the add-on runs): `%USERPROFILE%\backups\hutor\temp-matter`.
- Pending approvals: commit/push, install on Home, starting the SSH add-on to copy the bundle to `/share`.
- Next: install, set `confirm_hutor_server_offline`, check the log (IPv6 check) and that Home's OTBR/Matter are
  unaffected; then add the two temperature sensors to `sensor.house_mean_temperature` on Home (the Tenko firmware reads it).
