# Avent Local: handoff

## State (2026-12-25, 0.1.0)

- Run against the SCD973/26 from the development PC: data points to entity states (no broker), RTSP with
  H.264 1280x720 and PCMU audio. Go and Python tests pass.
- **Not run:** the Docker image (no Docker on the PC), the add-on on Home Assistant, MQTT, any write.
- Not pushed, not installed.

## Next

1. Install on Home (push/merge needs approval), fill options with `avent-local/spike/export.py`.
2. Feasibility stages B (reboot, internet blocked, P2P password stability) and C (writes, alerts, parallel
   sessions): plan in `E:\src\avent-local\docs\feasibility.md`. Each needs the user's permission.
3. Talkback; lullaby track selection (this camera's track ids are unknown to aventproxy).

## Notes

- Credentials for local runs: `E:\src\avent-local\spike\store.py` (encrypted, never print them).
- Built without per-task specs in `docs/tasks/`; further work uses them.
