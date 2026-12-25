# Avent Local

Not a medical device. Do not rely on it for the child's safety: keep the parent unit and its alarms.

## Setup

1. Give the baby unit a fixed IP address on the router.
2. Fill in the options. The credentials come once from the Tuya cloud; in the `avent-local` repository
   `python spike/export.py` puts them on the clipboard as YAML for "Edit in YAML" of the options page.
3. Start the add-on. A "Baby monitor" device appears in the MQTT integration.
4. Video: add the "Generic Camera" integration with the stream source `rtsp://127.0.0.1:38556/camera`
   (RTSP transport TCP) and leave the still image URL empty.

## Alert frames

`rtsp://127.0.0.1:38556/camera_alert` is the same video with a blinking frame drawn into the picture: red on motion,
yellow on sound or cry, both when both. Add it as a second "Generic Camera" (TCP). The frame is visible anywhere the
video is, picture-in-picture included. The video is re-encoded while somebody watches; `/camera` is not.

Motion and sound are the monitor's own alerts, so the matching alert must be switched on. The button
"Test alert frame" shows both frames for 20 s.

## What it does

| Direction | What |
|---|---|
| reads | breathing rate and SenseIQ state, sleep stage, temperature, settings, lullaby state, motion/sound alerts |
| writes | only when you use a control: night light, lullabies, alerts, SenseIQ, privacy |
| video | H.264 1280x720 and 8 kHz audio, opened while somebody watches, closed 20 s after |

## State of verification (0.1.0)

- Verified on an SCD973/26: reading data points, opening the video and audio stream over the LAN.
- **Not verified:** writing any control, motion and sound alerts,
  behaviour with the camera's internet blocked or after its reboot, stability of the P2P password.
  The meaning of the SenseIQ state codes comes from aventproxy.
- No talkback yet.

## Troubleshooting

- Entities unavailable: check the camera address; another program may hold its LAN sessions.
- No video: check `p2p_password`; if it changed, export the options again. A camera that booted without
  internet may answer and send no video.
