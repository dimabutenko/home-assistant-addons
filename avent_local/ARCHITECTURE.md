# Avent Local: architecture

One add-on, two processes, no cloud calls at runtime (only the sign-in).

- `app/` (Python): one LAN data connection (tinytuya, protocol 3.5) to the monitor, MQTT discovery,
  state and command topics under `avent_local/`. `entities.py` is pure (DPS tables, decoding), `main.py` does I/O.
- `rtsp/` (Go): RTSP server (gortsplib) on `/camera`. Opens the monitor's LAN stream on the first request and
  closes it 20 s after the last session. `rtsp/lan` is copied unmodified from aventproxy (MIT).
  `main.py` starts it and passes the credentials on stdin.
- `/camera_alert`: ffmpeg reads `/camera`, draws the frames (two `drawbox` filters switched by interactive commands
  on its stdin) and publishes back to the same server on a random path only it knows. The bridge sends the alert state
  to the server as JSON lines on stdin. Re-encoded with libx264 (Raspberry Pi 5 has no H.264 encoder), only while
  somebody reads it; audio is copied.
- Credentials come from the sign-in page (`app/signin.py`, ingress) or, as before, from the add-on options.
  The sign-in is the only cloud access: the client in `app/aventproxy` is copied unmodified from aventproxy.
  It saves the camera's keys and lullaby catalogue to `/data/account.json`, not the password or the session, and the bridge restarts
  itself (`execv`). The saved sign-in wins over the option keys; a typed `camera_host` wins over discovery.
- The ingress server listens on the host network, so it answers only the ingress proxy (172.30.32.2).

## Decisions

- Own add-on, not an integration: the stream needs a long-running process, and aventproxy's integration
  uses the cloud at runtime.
- `host_network: true`: the monitor sends media over UDP to the address it sees (as aventproxy's add-on does;
  NAT from the add-on network is untested). It also lets RTSP listen on 127.0.0.1 only, reachable by Home
  Assistant and by nothing else on the LAN. A non-loopback address requires a password.
- Entities cover one monitor. The camera entity is added by hand (Generic Camera): MQTT discovery has no
  streaming camera.
