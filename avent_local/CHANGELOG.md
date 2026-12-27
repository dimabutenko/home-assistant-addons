## 0.4.0

- Select "Lullaby": the camera's own list of lullabies; choosing one starts it. Sign in again on the add-on's
  web page to get the list.

## 0.3.1

- The configuration form no longer shows the empty camera and key fields. For manual setup they are under
  "Show unused optional configuration options".

## 0.3.0

- Sign in with the Baby Monitor+ account on the add-on's web page (email, password, emailed code): the add-on
  gets the keys itself and finds the camera on the network. Manually entered keys keep working.

## 0.2.1

- No more reconnecting every two minutes (entities briefly unavailable) while the monitor has nothing to report,
  for example with no child in bed: after 60 s of silence the add-on asks it for its state instead.

## 0.2.0

- Second video stream `/camera_alert`: a thick blinking frame inside the picture, red on motion and yellow on
  sound or cry. It is re-encoded on the Home Assistant machine only while somebody watches it.
- Button "Test alert frame" shows both frames for 20 s.

## 0.1.0

- First version: data points of the monitor as MQTT discovery entities (SenseIQ, temperature, night light,
  lullabies, alerts, privacy) and video with audio over RTSP, all on the local network.
