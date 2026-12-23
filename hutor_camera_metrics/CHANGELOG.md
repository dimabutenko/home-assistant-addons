# Changelog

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
