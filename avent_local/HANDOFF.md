# Avent Local: handoff

## State (2026-12-25, 0.1.0)

- Run against the SCD973/26 from the development PC: data points to entity states (no broker), RTSP with
  H.264 1280x720 and PCMU audio. Go and Python tests pass.
- **Not run:** the Docker image (no Docker on the PC), the add-on on Home Assistant, MQTT, any write.
- Pushed to `origin/main` (87987bc). Installed on Home.

## Next

Done 2026-12-26: installed on Home, options set (broker via `!secret`), started; log clean, 36
`*.baby_monitor_*` entities with live values. Writes still not tried. Watchdog is off.

1. Done 2026-12-26: `camera.baby_monitor` (`/camera`) and `camera.baby_monitor_alerts` (`/camera_alert`, 0.2.0,
   installed on Home). Over WebRTC: frames visible 1.7 s after the test button, audio stream complete; Supervisor shows
   about 13 % CPU for the add-on while watched, 1.6 % idle. Real motion events arrive with "Motion alert" on.
   Not checked: a real sound or cry event, sound level with a real sound (about -62 dBFS in a quiet room),
   picture-in-picture in the user's browser, added video delay.
2. Done 2026-12-26: view `baby` on the Overview dashboard of Home, using the alert stream.
3. Feasibility stages B (reboot, internet blocked, P2P password stability) and C (writes, alerts, parallel
   sessions), daytime, each with the user's permission: `E:\src\avent-local\docs\feasibility.md`.
4. Talkback; lullaby track selection.

## Notes

- Credentials for local runs: `E:\src\avent-local\spike\store.py` (encrypted, never print them).
- Built without per-task specs in `docs/tasks/`; further work uses them.
