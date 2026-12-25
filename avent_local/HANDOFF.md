# Avent Local: handoff

## State (2026-12-25, 0.1.0)

- Run against the SCD973/26 from the development PC: data points to entity states (no broker), RTSP with
  H.264 1280x720 and PCMU audio. Go and Python tests pass.
- **Not run:** the Docker image (no Docker on the PC), the add-on on Home Assistant, MQTT, any write.
- Pushed to `origin/main` (87987bc). Installed on Home.

## Next

Done 2026-12-26: installed on Home, options set (broker via `!secret`), started; log clean, 36
`*.baby_monitor_*` entities with live values. Writes still not tried. Watchdog is off.

1. Done 2026-12-26: Generic Camera `camera.baby_monitor` added (TCP); the add-on log shows the stream starting and
   stopping. HLS has no audio (PCMU). WebRTC through HA delivers 1280x720 video and the full audio stream, but at
   about -62 dBFS (peak 24-32 of 32768): a quiet room or a level problem in the add-on, not known yet. Check with a
   real sound in the room.
2. Done 2026-12-26: view `baby` on the Overview dashboard of Home. The user likes it. The video has blinking frames: red on motion,
   yellow on sound or cry (`/config/www/baby-frame-*.svg`). Not seen firing: no motion or sound event observed yet.
3. Feasibility stages B (reboot, internet blocked, P2P password stability) and C (writes, alerts, parallel
   sessions), daytime, each with the user's permission: `E:\src\avent-local\docs\feasibility.md`.
4. Talkback; lullaby track selection.

## Notes

- Credentials for local runs: `E:\src\avent-local\spike\store.py` (encrypted, never print them).
- Built without per-task specs in `docs/tasks/`; further work uses them.
