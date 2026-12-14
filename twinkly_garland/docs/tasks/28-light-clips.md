# 28: Lighter thumbnails

Changed by the user, 2026-12-14: no thinning; all LEDs and frames, sent packed ("Done in 1.6.2"). Scope and
Constraints below are the first plan.

## Goal
Several times less to send and to draw, looking the same on a card. Item 4 of the scan.

## Scope
- Fewer LEDs (picked evenly over the area, not by index) and fewer frames for thumbnails.
- The present full clips stay behind one switch in the code, so that it can be turned back at once (user, 2026-12-14).

## Constraints
- The effect is computed as now (same picture), only what is sent is thinned.

## Verification
Size before and after; side-by-side pictures shown to the user.

## Definition of Done
The user likes the look; else the switch is turned back.

## Done in 1.6.2 (2026-12-14), accepted by the user
- Thinning (300 LEDs, 5 fps) was tried and dropped: fewer single sparks, and packing gives much of the gain without it.
- `clip_wire` (`app/layered.py`) and `unpackClip` (`web/src/app/api.ts`): 32 shades a channel, each LED's values over
  time as changes, zlib. Switch: `CLIP_PACKED` (False: as up to 1.6.1). The disk keeps the frames as computed.
- Size, the user's 84 effects on the 600 LEDs of one garland, deflated as ingress does it: 2.7-3.2 MB to 1.3-1.4 MB.
  Drawing on the phone is as before. Needs `DecompressionStream` in the browser (Safari 16.4 or newer).
- Pictures for the user: `renders/light/balcony.png`, `tree.png` (untracked; a still before and after).
- Run: all tests, `ng build`, Edge headless on a local server with the user's effects and layouts: 88 clips unpacked
  by the page equal the packed ones, largest colour difference 4 of 255, 1.38 MB deflated, a reload asks for none.
  Not run: the add-on on Home Assistant, ingress with the new code, a phone.
