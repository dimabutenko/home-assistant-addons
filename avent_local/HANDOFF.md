# Avent Local: handoff

## State (2026-12-25, 0.1.0)

- Run against the SCD973/26 from the development PC: data points to entity states (no broker), RTSP with
  H.264 1280x720 and PCMU audio. Go and Python tests pass.
- **Not run:** the Docker image (no Docker on the PC), the add-on on Home Assistant, MQTT, any write.
- Pushed to `origin/main` (87987bc). Installed on Home.

## Next

Done 2026-12-26: installed on Home, options set (broker via `!secret`), started; log clean, 36
`*.baby_monitor_*` entities with live values. Writes still not tried. Watchdog is off.

1. Video in Home Assistant is not checked: add the Generic Camera (`rtsp://127.0.0.1:38556/camera`, TCP).
2. Check that the stream plays and that the add-on log shows it starting and stopping.
3. Requested by the user (2026-12-25): a tab on their main dashboard with everything from the monitor.
4. Feasibility stages B (reboot, internet blocked, P2P password stability) and C (writes, alerts, parallel
   sessions), daytime, each with the user's permission: `E:\src\avent-local\docs\feasibility.md`.
5. Talkback; lullaby track selection.

## Notes

- Credentials for local runs: `E:\src\avent-local\spike\store.py` (encrypted, never print them).
- Built without per-task specs in `docs/tasks/`; further work uses them.
