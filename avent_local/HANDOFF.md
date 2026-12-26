# Avent Local: handoff

## State (2026-12-26, 0.2.1)

0.2.1 is pushed to `origin/main`, installed on Home and in daily use. Watchdog is off. Options use the broker
through `!secret`. Worktree branch: `avent_local/initial` (pushed with `HEAD:main`; other sessions push there too,
so fetch and rebase first).

## 0.3.0 (2026-12-26): sign-in page, pushed, runs on Home

[docs/tasks/02-account-sign-in.md](docs/tasks/02-account-sign-in.md). Verified on Home: image built, the user signed
in on the add-on's page, the log shows the camera found on the network and the video password received, the add-on
restarted and reconnected, both cameras return a frame, entities report values. The option keys were then
cleared on Home; after a restart video and data work from the saved sign-in alone.
**Not verified:** choosing among several devices; a second sign-in ("video password unchanged/changed", stage B);
the 0.3.1 form
(not pushed). Host network stays (stream
over UDP); the page accepts only the ingress proxy.

## Done

- Cameras `camera.baby_monitor` (`/camera`) and `camera.baby_monitor_alerts` (`/camera_alert`, frames drawn in the
  video); view `baby` on the Overview dashboard of Home uses the second one. The user likes the dashboard.
- 0.2.1: a quiet monitor is asked for its state instead of being reconnected.

## Verified

- On Home over WebRTC: alert frames visible 1.7 s after the test button, audio stream complete; Supervisor shows
  about 13 % CPU for the add-on while watched, under 2 % idle (ffmpeg stops without viewers).
- Real motion events arrive with "Motion alert" on. One write works: the user switched it on (data point 134).
- 0.2.1: 7 minutes on Home with no child in bed, no reconnect (before: one every 105 s).

## Not verified

- A real sound or cry event; sound level with a real sound (about -62 dBFS in a quiet room).
- Picture-in-picture in the user's browser; the video delay added by re-encoding.
- Other writes; behaviour after a camera reboot or with its internet blocked; P2P password stability; parallel
  sessions with the parent unit and the Philips app.

## Notes

- Credentials for local runs: `E:\src\avent-local\spike\store.py` (encrypted, never print them).
- The `local_key` was once printed into a chat by `smart-home/tools/ha_addon.py` (masking fixed since). The user was
  told; re-pairing to change it was not discussed further.
- `/config/www/baby-frame-*.svg` on Home are unused leftovers.

## Next

1. Feasibility stage B (reboot, internet blocked, P2P password stability) from
   `E:\src\avent-local\docs\feasibility.md`: daytime, ask the user before each step.
2. Stage C (writes, alerts, parallel sessions), each with the user's permission.
3. Talkback; lullaby track selection.
