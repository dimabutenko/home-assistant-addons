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
| `diag_enabled` | `false` | Scheduled diagnostics (see below). Off by default, so a deploy never contacts the camera for it |
| `diag_interval_h` | `1` | Hours between two diagnostic dumps (1 to 24) |
| `ssh_enabled` | `false` | SSH poll of the camera shell (see below). Off by default; the SSH service of the camera must be switched on by hand in its web UI |
| `ssh_port` | `22` | SSH port of the camera |
| `ssh_interval` | `120` | Seconds between SSH polls (60 to 600; in practice a multiple of `interval`, the poll runs inside the main loop) |
| `loki_url` | `http://896c87a1-alloy-logs:3500/loki/api/v1/push` | Push URL of the Alloy add-on for the diagnostic lines (Alloy sets the labels, masks secrets); empty = not sent |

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

## Diagnostics (encoder frame loss, stalls, reboots)

Optional (`diag_enabled`). Once per `diag_interval_h` the add-on downloads the camera diagnostic dump
(`GET System/diagnosedData`, about 1.8 MB of text, **works only for the Administrator user type**; Operator gets 403), keeps the
significant lines and sends them to Loki, so frame loss and glitches can be matched with the metrics in Grafana.
It is a read-only GET: no camera setting or preset is touched.

- **Kept** (all of them, nothing sampled): every line at error or warning level (`ERR`, `WRN`, `[E]`, `[W]`, `error`, `warn`,
  `fail`) and the DSP frame-loss detector (`FLD`, `lost frame`, `frame interval`, `rcv N frames cost`, `FLD start! fps=`),
  plus, on lines that carry a time: reboot, watchdog, ktrap, exception, crash, oom, fatal, timeout, disconnect, `IPVBC`,
  `bsc lnk`. Static dumps of `/proc` and `ps` are not scanned for the weak words (they contain `ipc_reboot`, `AttemptFails`, `Zoom`).
- **Loki** (labels set by Alloy `40-push.alloy` from the raw input labels `producer="camera"`, `name=<module>`): stream `{site="hutor", device="camera-hutor", source="camera", service_name="camera-dsp|camera-isp|camera-bsp|camera-heop|camera-syslog|camera-other"}` (final label scheme; before 0.3.0: `job="hutor_cam_diag", camera, module`) with the original
  time of each line. Camera wall-clock lines are taken as UTC (since 2026-12-24 the camera zone is UTC; before it the dump said "UTC" but printed UTC+3, and stamps from that time are still recognised until 2026-12-31); kernel
  `[uptime]` lines are resolved with the uptime/date pair printed in the dump (accurate to about half a minute). Lines without
  a time (static ISP errors) get the collection time and are folded to one line per text with `[xN]`. One extra line per dump,
  `diag snapshot ...`, carries the counters. Lines older than 6.5 days are not sent (Loki rejects them); they are only counted in the log.
- **Dedupe**: the dump is a snapshot of ring buffers, so consecutive dumps overlap. A line is sent only if its (time, text,
  multiplicity) was not sent before; the state is in `/data/diag/state.json` and is updated only after Loki accepted the batch.
- **Line order**: the camera stamps whole seconds, so the ordinal of a line inside its second is added to the timestamp as nanoseconds.
- **No dump is stored**: only the significant lines go to Loki; the camera dump is dropped after parsing.
- **Metrics**: `hutor_cam_enc_lost_frame_total{chn=0|1|2}` (counter of the encoder, resets on reboot),
  `hutor_cam_diag_fld_pairs` (number of `FLD start!` lines in the dump), `hutor_cam_tcp_retrans_segs`,
  `hutor_cam_rtsp_sendq_max_bytes`, `hutor_cam_rtsp_sessions`, `hutor_cam_diag_lines_seen`, `_kept`, `_new`, `hutor_cam_diag_loki_ok`.
- **Lockout safety**: a failed download (401, 403, timeout, bad answer) is never retried; the job pauses for at least 36 minutes and
  logs it. A 401/403 also pauses the whole add-on's camera access (the shared 35 minute rule). The job runs in the main loop, its
  errors are caught, and the metrics loop continues. The camera has little free RAM: after switching the schedule on, compare
  `hutor_cam_cpu_percent`, `hutor_cam_memory_usage_percent` and `[DSP_FLD] ... lost frame` lines around the dump, and lengthen
  `diag_interval_h` if the download itself causes frame loss.

First run, by hand (once; one request, no retry), from the add-on shell or a local checkout:
`python -m camera_metrics --diag-once --dry-run` (downloads, parses, prints the report, pushes and saves nothing), then
without `--dry-run` to send. Offline on a saved dump (no network at all):
`python -m camera_metrics --diag-file dump.txt`. Locally add `--data-dir <folder>` (the state file goes there) and the credentials in `HUTOR_CAM_USER`/`HUTOR_CAM_PASS`. Only then set `diag_enabled: true`.

## SSH poll (kernel log and link counters)

Optional (`ssh_enabled`, needs the camera SSH service and the Administrator account of `camera_user`). Every `ssh_interval` seconds
the add-on opens ONE interactive session to the camera shell ("Protect Shell"; `exec` is refused, so the shell is driven with
paramiko), runs a hard whitelist, and closes it (30 s deadline). Read-only: the whitelist is exact strings in code
(`getDateInfo`, `dmesg`, `getPreviewStatus`, `ifconfig`, `top -b -n 1`, `diagnose 2`, `diagnose 1`); anything else raises
before it is sent. Never added: `reset`, `updateCamera`, `set*`, `debug`, `redirect`.

- **Loki**: the kernel lines of `dmesg` go to the same stream as the kernel part of the dump,
  `{site="hutor", device="camera-hutor", source="camera", service_name="camera-bsp"}`, with the **device event time in UTC**:
  the newest `dmesg` stamp (uptime) is paired with the camera clock of `getDateInfo` (the camera clock, UTC since 2026-12-24, UTC+3
  Minsk before); accuracy about 2 s. The noise line `sh: drop_caches: 3` (about one per 1.2 s) is not sent, only counted.
  Dedupe by (boot, kernel stamp, text) with a cursor in `/data/ssh/state.json`, advanced only after Loki accepted the batch; a reboot
  (uptime goes back) starts a new boot. Lines outside the Loki window are counted in the log, not sent.
- **Split with the diagnostic dump**: while `ssh_poll_ok` was 1 within the last 3 intervals, the dump no longer sends its kernel-format lines
  (no duplicates); everything else of the dump (DSP `FLD`/`lost frame`, ISP, heop, syslog, enc counters) stays, and when SSH is off or failing
  the dump keeps its kernel lines as the fallback. The dump interval is unchanged.
- **Metrics** (label `camera="hutor"`): `hutor_cam_ssh_poll_ok`, `hutor_cam_ssh_poll_duration_seconds`, `hutor_cam_ssh_clock_skew_seconds`
  (camera clock minus add-on clock; a wrong camera clock shows here and in the log), `hutor_cam_ssh_loki_ok`,
  `hutor_cam_dmesg_drop_caches_total`; `hutor_cam_net_{rx,tx}_{packets,errors,dropped,overruns,bytes}_total{iface=eth0|br0}` (counters),
  `hutor_cam_top_cpu_percent{mode}`, `hutor_cam_load{window=1m|5m|15m}`, `hutor_cam_meminfo_kb{field}`, `hutor_cam_irq_total{name=eth|nand|mmc}`,
  `hutor_cam_preview_links{ch}`, `hutor_cam_preview_clients{stream}`, `hutor_cam_preview_overlapped_times{stream}`,
  `hutor_cam_preview_capture_fps`, `hutor_cam_record_active`, `hutor_cam_playback_links`.
- **Lockout safety**: a refused login pauses the job and the whole add-on's camera access (shared account) for at least 36 minutes and is never
  retried; other errors back off 1x, 2x, 4x the interval up to 30 minutes. Errors are caught, the metrics loop continues.

First run by hand (one session, no retry): `python -m camera_metrics --ssh-once --dry-run` (polls, parses, prints the report; pushes and saves nothing),
then without `--dry-run`. Credentials in `HUTOR_CAM_USER`/`HUTOR_CAM_PASS`, `--data-dir <folder>` for the state. Only then set `ssh_enabled: true`.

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
python tests/test_diag.py     # parser, dedupe, job; no camera
python tests/test_ssh.py      # SSH parsers (real fixtures), whitelist, time conversion, dedupe, backoff; no camera
```
