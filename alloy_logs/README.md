# Alloy Logs

Grafana Alloy for the Home log pipeline: the HA host journal and the syslog that syslog-ng forwards, to Loki. The pipeline itself (labels, secret masking) lives in `*.alloy` files in the HA config folder `alloy/`, not in the add-on. See `DOCS.md`.
