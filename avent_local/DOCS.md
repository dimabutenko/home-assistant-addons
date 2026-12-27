# Avent Local

Not a medical device. Do not rely on it for the child's safety: keep the parent unit and its alarms.

## Setup

1. Give the baby unit a fixed IP address on the router.
2. Start the add-on and open its web page. Sign in with the Baby Monitor+ account, enter the code from the
   email, and choose the camera if there are several.
3. The add-on restarts and a "Baby monitor" device appears in the MQTT integration.
4. Video: add the "Generic Camera" integration with the stream source `rtsp://127.0.0.1:38556/camera`
   (RTSP transport TCP) and leave the still image URL empty.

## Sign-in

The cloud is used only while you sign in. The add-on keeps the camera's local key, video password and your
account user id and the lullaby list in `/data/account.json` (not encrypted, included in Home Assistant backups). Your account
password and the cloud session are not stored.

The saved sign-in replaces the keys in the configuration. Sign in again if the keys change, for example after
pairing the camera again. An empty `camera_host` searches the network at every start; a value you type wins.

Manual setup still works: under "Show unused optional configuration options" fill in `camera_host`, `device_id`,
`local_key`, `p2p_password` and `uid`.

## Lullabies

The select "Lullaby" lists the camera's lullabies and recordings; choosing one starts playing it at once. The list
is fetched when you sign in: sign in again after adding or removing a recording in the Philips app. Without a
sign-in (keys typed into the configuration) there is no select.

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

## Without internet

A running camera keeps streaming to Home Assistant with its internet blocked. A camera that booted without internet
(for example after a power cut while the connection is down) gives no video until the internet returns; the
parent unit still works.

## State of verification

- Verified on an SCD973/26: signing in, finding the camera, data points, video and audio over the LAN, night light,
  lullaby play/stop/next/previous and volume, a camera reboot, its internet blocked, the P2P password across reboots.
- **Not verified:** the lullaby list and choosing from it, motion and sound alert frames on real events, stability of the P2P password across sign-ins.
  The meaning of the SenseIQ state codes comes from aventproxy.
- No talkback yet.

## Troubleshooting

- Entities unavailable: check the camera address (`camera_host`); another program may hold its LAN sessions.
- No video: the video password may have changed; sign in again. A camera that booted without
  internet may answer and send no video.
