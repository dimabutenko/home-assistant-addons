# 03: lullaby list (0.4.0)

## Goal

Choose a lullaby by name from Home Assistant. Built-in track id blocks (aventproxy) do not fit this camera.

## Scope

- At sign-in fetch `get_audio_catalogue(devId, "phi-no-bm")` (`audioInfoVOList`: `id`, `name`) and save it in
  `/data/account.json`. A failed fetch does not fail the sign-in and keeps the saved list of the same camera.
- MQTT select `lullaby`; choosing writes `{"202": {"bizcode": "phi-no-bm", "id": N}, "201": "play"}` (as JSON
  text in 202); the state comes from data point 248.
- Dashboard (Home, view `baby`): choosing while nothing plays asks for confirmation.

## Constraints

Choosing makes sound next to a child: every live test needs the user's approval.

## Verification

`python tests/test_addon.py`; on Home: the user signs in again, the select lists the lullabies, the user chooses
one. The sign-in log line tells whether the video password changed.

## Definition of Done

Verified on Home and the popup is on the dashboard.
