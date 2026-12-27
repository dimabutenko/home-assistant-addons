# Avent Local: handoff

## State (2026-12-27, 0.3.1)

0.3.1 is pushed to `origin/main` and runs on Home from the saved sign-in alone (key options cleared). The user
confirmed night light, brightness, lullaby play/stop and volume from the dashboard; state reporting of the light and
the lullaby over LAN was seen in HA history.

## Requested on 2026-12-27, not started

1. **Dashboard popups** (Overview, view `baby`; change asked for by the user). Confirm only what turns something on:
   light on, lullaby play. No popup for off/stop/pause; next/prev need none while `sensor.baby_monitor_lullaby_state`
   is `playing`, and keep one otherwise. Lovelace has no conditional confirmation: two cards per control with
   `visibility`. Brightness, volume, timers and mode open more-info and cannot confirm; whether changing them (or
   next/prev) while off starts the light or music is unknown: the user tests it, then decide (hide while off?).
   Back up the dashboard config first.
2. **Lullaby list** (proposal, needs approval; 0.4.0): at sign-in fetch `get_audio_catalogue(devId, "phi-no-bm")`
   (`result["audioInfoVOList"]`: `id`, `name`, `isPreset`), save it, offer an MQTT select; choosing writes
   `{"202": json {"bizcode": "phi-no-bm", "id": N}, "201": "play"}` (aventproxy `select.py`). Built-in id blocks do
   not fit this camera (current id 19907789). The user has to sign in again, which also checks P2P password
   stability.

## Open checks

- Stage B (daytime, no child, user acts): reboot with internet; block the camera's internet on the Keenetic and
  check video and data; reboot while blocked (aventproxy: no media after an offline boot); unblock.
- Real motion and sound frames; SenseIQ values with the child in bed (history not looked at); parent unit and
  Philips app at the same time as HA; video sound and picture-in-picture; lullaby keeps playing when video opens.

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

