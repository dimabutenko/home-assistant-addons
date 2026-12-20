# Changelog

## 0.1.2

- `hutor_cam_frame_noise` is now the 25th percentile over 16x16 blocks of the RMS frame difference, so moving regions (branches, clouds)
  no longer count as noise. At night it stays about the same as in 0.1.1 (around 1.5); the dawn rise seen with 0.1.1 may have been partly motion (not verified).

## 0.1.1

- Fix: `hutor_cam_frame_noise` was always 0 on the night picture (median absolute deviation, and over half of the pixels are identical between two frames). Now the RMS of the clipped frame difference; typical night value about 1.5. `hutor_cam_frame_score` shifts by about -1.1 because of that, so do not compare it with values from 0.1.0.

## 0.1.0

- First version. Every `interval` seconds: frame metrics (3 frames from the camera snapshot or from Frigate), camera
  image settings, active preset, device state and health, pushed to VictoriaMetrics (`/api/v1/import/prometheus`).
- Read-only. After the first failed login (HTTP 401) the camera is not contacted for 35 minutes.
