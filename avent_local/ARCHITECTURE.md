# Avent Local: architecture

One add-on, two processes, no cloud calls at runtime.

- `app/` (Python): one LAN data connection (tinytuya, protocol 3.5) to the monitor, MQTT discovery,
  state and command topics under `avent_local/`. `entities.py` is pure (DPS tables, decoding), `main.py` does I/O.
- `rtsp/` (Go): RTSP server (gortsplib) on `/camera`. Opens the monitor's LAN stream on the first request and
  closes it 20 s after the last session. `rtsp/lan` is copied unmodified from aventproxy (MIT).
  `main.py` starts it and passes the credentials on stdin.
- Credentials come from the add-on options; the add-on never logs in to the cloud.

## Decisions

- Own add-on, not an integration: the stream needs a long-running process, and aventproxy's integration
  uses the cloud at runtime.
- `host_network: true`: the monitor sends media over UDP to the address it sees (as aventproxy's add-on does;
  NAT from the add-on network is untested). It also lets RTSP listen on 127.0.0.1 only, reachable by Home
  Assistant and by nothing else on the LAN. A non-loopback address requires a password.
- Entities cover one monitor. The camera entity is added by hand (Generic Camera): MQTT discovery has no
  streaming camera.
