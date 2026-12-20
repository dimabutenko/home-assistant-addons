# Hutor Camera Metrics

Every `interval` seconds the add-on reads the Hutor camera (Hikvision DS-2CD26126G3-IZS2UY/SL, ISAPI over HTTP digest) and
pushes one batch of metrics to VictoriaMetrics, so Grafana can compare camera presets across nights and conditions.
**It only reads**: no PUT/POST/DELETE is ever sent to the camera or to Frigate. It needs no Supervisor or Home Assistant API,
no ingress, no published port and no host network.

## Lockout warning

The camera locks an account for **30 minutes after 5 failed logins**. The add-on therefore sends credentials once per request
and never retries. On the first HTTP 401 it logs **one** warning, sets `hutor_cam_up` to 0 and does **not contact the camera
for 35 minutes** (a restart of the add-on starts a new attempt, so fix the password before restarting). Use a dedicated
read-only account (role Operator) and do not log in to the camera with the same account while the add-on runs after a
password change.

## Options

| Option | Default | Meaning |
|---|---|---|
| `camera_host` | `192.168.0.105` | Camera address as seen from Home Assistant (the Hutor LAN over the site VPN) |
| `camera_user`, `camera_password` | empty | Camera account (the password is a password field; never logged) |
| `frame_source` | `camera` | `camera`: snapshot `Streaming/channels/101/picture` at 1280x720. `frigate`: `<frigate_url>/api/<frigate_camera>/latest.jpg?h=720` |
| `frigate_url` | `http://ccab4aaf-frigate:5000` | Frigate internal address (unauthenticated port 5000), used only for `frigate` |
| `frigate_camera` | `hutor_camera` | Camera name in Frigate |
| `victoria_url` | `http://1bd4a9fb-victoria-metrics:8428` | VictoriaMetrics base URL; the add-on posts to `/api/v1/import/prometheus` |
| `interval` | `60` | Seconds between cycles (30 to 600) |
| `log_level` | `info` | `debug` also logs every cycle's metrics |

The Frigate `latest.jpg` can repeat the same frame, which makes `hutor_cam_frame_noise` read too low; the camera snapshot is
the reference source (the numbers match `tools/hutor_camera/preset.py` of the smart-home repository).

## Request budget per cycle

On the camera: `GET System/status`, `GET Image/channels/1`, `GET Image/channels/1/mountingScenario` and, with
`frame_source: camera`, 3 snapshots 0.6 s apart. With `frigate` the 3 frames come from Frigate and the camera gets only the 3 GETs.

## Metrics

All carry `camera="hutor"` and the cycle's timestamp.

| Metric | Meaning |
|---|---|
| `hutor_cam_frame_mean`, `_spread`, `_noise`, `_clip`, `_sharpness`, `_score` | Frame quality of rows 150..700 of a 1280x720 frame, grayscale, median of 3 frames: mean, p95-p5, temporal noise (MAD), fraction of pixels >=250 or <=5, gradient energy, the combined score (higher is better) |
| `hutor_cam_frame_saturation` | Mean HSV saturation 0..1 of the colour frame (about 0 in IR mode: tells day from night) |
| `hutor_cam_param{name=...}` | Static configuration, not live exposure (the camera does not expose that to Operator): `shutter_max_s`, `gain_limit`, `brightness`, `contrast`, `saturation`, `sharpness`, `noise_reduce`, `ir_limit`, `dehaze_level`, `wdr_level`, `hlc_level`, and as numbers `wdr_mode` (0 close, 1 open, 2 auto), `blc_enabled`, `hlc_enabled`, `dehaze_on`, `scene` (0 normal, 1 backlight, 2 frontlight, 3 lowIllumination, 4 custom1, 5 custom2) |
| `hutor_cam_preset_info{preset="<name>"}` | 1 for the preset whose every key equals the live settings, else `preset="custom"`. Only one series at a time |
| `hutor_cam_preset_distance` | Number of differing keys against the closest preset |
| `hutor_cam_cpu_percent`, `_memory_usage_percent`, `_uptime_seconds` | Camera device state (`System/status`) |
| `hutor_cam_icr_shift_total` | Day/night IR-cut filter switches |
| `hutor_cam_lens_zoom_reverse_total`, `_lens_focus_reverse_total` | Lens motor reversals |
| `hutor_cam_up`, `hutor_cam_frame_ok`, `hutor_cam_cycle_seconds` | Camera answered this cycle; frames were read; duration of the cycle |

A metric whose source failed in a cycle is left out (no zeros). If the frames fail, the frame metrics are skipped but the
camera state is still pushed.

## Presets

The preset files are a copy of `instances/hutor/camera/presets/*.json` of the **smart-home repository, which is the source of
truth** (format: `docs/hutor-camera-tuning.md` there). The copy lives in the image under `presets/`; update it when a preset
changes there. Files in the add-on config folder `presets/` (`/addon_configs/<slug>/presets/*.json`, same format) are read
too and override a bundled preset of the same name. Both are reloaded every cycle. Compared keys: all image parameters and the
scene, except lens focus, PTZ, `ShutterLevel` and the white balance gains.

## Health

If VictoriaMetrics cannot be reached for 10 cycles in a row, the process exits with an error. Enable **Watchdog** in the
add-on settings so the Supervisor restarts it.

## Local run (development)

```
HUTOR_CAM_USER=... HUTOR_CAM_PASS=... python -m camera_metrics --once --dry-run
python tests/test_metrics.py
```
