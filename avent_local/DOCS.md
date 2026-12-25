# Avent Local

Not a medical device. Do not rely on it for the child's safety: keep the parent unit and its alarms.

## Setup

1. Give the baby unit a fixed IP address on the router.
2. Fill in the options. The credentials come once from the Tuya cloud; in the `avent-local` repository
   `python spike/export.py` puts them on the clipboard as YAML for "Edit in YAML" of the options page.
3. Start the add-on. A "Baby monitor" device appears in the MQTT integration.
4. Video: add the "Generic Camera" integration with the stream source `rtsp://127.0.0.1:38556/camera`
   (RTSP transport TCP) and leave the still image URL empty.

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
