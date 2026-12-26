# Changelog

## 0.4.4

- The lines of one second keep their order in Loki: the camera stamps whole seconds, so each line of a diagnostic dump is sent with its ordinal inside that second added as nanoseconds. Identical lines of one second are no longer merged by Loki. Entries already in Loki are not changed.

## 0.4.3

- The camera clock is now UTC (the camera time zone was changed from UTC+3 to UTC on 2026-12-24): `diag.TZ_HOURS` is 0.
- Transition until 2026-12-31 (`diag.LEGACY_UNTIL`): a camera clock or a stamp that would lie more than 5 minutes in the future is read as an old UTC+3 time (minus 3 h), and a line that was already sent with its old time is not sent again at the shifted time. After that date the code can be removed.

## 0.4.2

- Stops cleanly on SIGTERM (exit 0): before, the Supervisor killed the add-on after 10 s (exit 137) and left it in state "error" after every stop or restart.
- The startup log shows the real add-on version (it was hard-coded as 0.4.0).

## 0.4.1

- Lines go to the Alloy add-on push input (port 3500, default `loki_url` changed) with only the input labels `producer="camera"` / `name=<module>`; Alloy masks secrets and sets the same final labels as before (`site="hutor"`, `device="camera-hutor"`, `source="camera"`, `service_name="camera-<module>"`). An option `loki_url` set by hand must be changed. Needs Alloy Logs 0.2.0 and `40-push.alloy`.

## 0.4.0

- New optional SSH poll (`ssh_enabled`, `ssh_port`, `ssh_interval`, default off): one read-only session to the camera shell every `ssh_interval` s with a hard
  command whitelist (`getDateInfo`, `dmesg`, `getPreviewStatus`, `ifconfig`, `top -b -n 1`, `diagnose 2`, `diagnose 1`). Kernel lines go to Loki
  (`service_name="camera-bsp"`) with the device event time in UTC, deduplicated by (boot, stamp, text); the noise line `drop_caches: 3` is only counted.
  Counters (network, CPU/load, memory, interrupts, preview/stream state) go to VictoriaMetrics.
- While the SSH poll is healthy the diagnostic dump no longer sends its kernel-format lines (no duplicates); with SSH off or failing it keeps them as the fallback.
- A refused SSH login pauses all camera access for at least 36 minutes (the account is shared with ISAPI).
- `--ssh-once [--dry-run]` for one manual poll. Dockerfile: `py3-paramiko`.

## 0.3.0

- Loki stream of the diagnostics collector uses the final label scheme of the smart-home repo (docs/log-labels.md): `site="hutor"`, `device="camera-hutor"`, `source="camera"`, `service_name="camera-<module>"`. The labels `job`, `camera` and `module` are no longer sent (breaking for queries on the old labels; old lines are migrated in Loki separately).

## 0.2.1

- Loki stream `job="hutor_cam_diag"` carries the labels `site="hutor"`, `device="camera-hutor"`, `source="camera"` (label scheme of the smart-home repo, docs/log-labels.md). Old labels (`camera`, `module`) are unchanged.

## 0.2.0

- New optional diagnostics collector (`diag_enabled`, default off): downloads `System/diagnosedData` every `diag_interval_h` hours
  (Administrator user type only), keeps the significant lines (errors, warnings, DSP frame loss `FLD`, reboots, ...) and sends them
  to Loki (`job="hutor_cam_diag"`), deduplicated across overlapping dumps; counters to VictoriaMetrics
  (`hutor_cam_enc_lost_frame_total{chn}`, `hutor_cam_diag_fld_pairs`, ...). The dump itself is not stored.
- New options `diag_enabled`, `diag_interval_h`, `loki_url`. Nothing is scheduled on deploy; the first download is manual (`--diag-once`).
- A failed download is never retried and pauses the job for at least 36 minutes; a 401/403 also pauses the camera polling. HTTP 403
  on other endpoints behaves as before.
- Local parsing of a saved dump: `python -m camera_metrics --diag-file dump.txt`.

## 0.1.2

- `hutor_cam_frame_noise` is now the 25th percentile over 16x16 blocks of the RMS frame difference, so moving regions (branches, clouds)
  no longer count as noise. At night it stays about the same as in 0.1.1 (around 1.5); the dawn rise seen with 0.1.1 may have been partly motion (not verified).

## 0.1.1

- Fix: `hutor_cam_frame_noise` was always 0 on the night picture (median absolute deviation, and over half of the pixels are identical between two frames). Now the RMS of the clipped frame difference; typical night value about 1.5. `hutor_cam_frame_score` shifts by about -1.1 because of that, so do not compare it with values from 0.1.0.

## 0.1.0

- First version. Every `interval` seconds: frame metrics (3 frames from the camera snapshot or from Frigate), camera
  image settings, active preset, device state and health, pushed to VictoriaMetrics (`/api/v1/import/prometheus`).
- Read-only. After the first failed login (HTTP 401) the camera is not contacted for 35 minutes.
