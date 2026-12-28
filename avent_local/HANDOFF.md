# Avent Local: handoff

## State (2026-12-27, 0.3.1)

0.3.1 is pushed to `origin/main` and runs on Home from the saved sign-in alone (key options cleared). The user
confirmed night light, brightness, lullaby play/stop and volume from the dashboard; state reporting of the light and
the lullaby over LAN was seen in HA history.

## Done on 2026-12-27

- Dashboard popups (Overview, view `baby`): confirmation only for light on and for play/next/prev while nothing
  plays (two cards per control with `visibility`). Saved and read back; the look was not checked in a browser.
  Backup of the previous config: `%USERPROFILE%/backups/ha/lovelace/`.
- Feasibility stage B except a second sign-in: results in `E:/src/avent-local/docs/feasibility.md`. A camera
  booted without internet gives no video in Home Assistant until the internet returns.

## 0.4.0: lullaby list (2026-12-27, pushed, installed on Home, signed in, dashboard done)

[docs/tasks/03-lullaby-list.md](docs/tasks/03-lullaby-list.md). Remaining, in order:

1. DONE: pushed and updated on Home, the log shows the camera connected.
2. DONE: the user signed in again: 15 lullabies, video password unchanged, `select.baby_monitor_lullaby` exists.
3. DONE: view `baby` has one button per lullaby (confirmation while nothing plays) and the selected name without a
   tap action. Saved and read back; the look was not checked in a browser. The names are copied into the dashboard:
   redo the buttons if the list changes.
4. Open: the user chooses a lullaby from the dashboard (makes sound), then check the state and data point 248.

## Open checks

Offline boot: why the monitor ignores the offer is unknown (clock not set is only a guess; the parent unit's link
was not investigated). Possible tests, each with the user's approval: does the Philips app on Wi-Fi get video after
an offline boot; does allowing only NTP help.

Real motion and sound frames; SenseIQ values with the child in bed; parent unit and Philips app at the same time
as HA; video sound and picture-in-picture; data points after an offline boot.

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

