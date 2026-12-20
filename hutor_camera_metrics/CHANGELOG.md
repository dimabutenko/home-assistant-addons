# Changelog

## 0.1.0

- First version. Every `interval` seconds: frame metrics (3 frames from the camera snapshot or from Frigate), camera
  image settings, active preset, device state and health, pushed to VictoriaMetrics (`/api/v1/import/prometheus`).
- Read-only. After the first failed login (HTTP 401) the camera is not contacted for 35 minutes.
