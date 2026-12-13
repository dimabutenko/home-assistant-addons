# Cube Trainer: architecture

## Goal
A smart cube trainer served through Home Assistant ingress: scrambles, timer, solve history,
stage analysis and algorithm training. Own name and design.

## Decisions
- **Bluetooth lives in the browser** (Web Bluetooth). The add-on never touches the server's Bluetooth.
- **Static page** built with esbuild (plain JavaScript, no framework), served by nginx on the
  ingress port. No backend yet: it arrives with solve history, which will be stored in `/data`.
- **gan-web-bluetooth 3.0.2** (MIT, on npm) for the cube protocol. The GAN 12 ui FreePlay uses
  its Gen2 protocol. `smartcube-web-bluetooth` (more brands) is the candidate if other cubes are
  needed; it is not published on npm.
- **MAC address**: typed value first, then the library's automatic detection. Kept in the
  browser's localStorage once the cube state decodes correctly.
- **Local build** by the Supervisor (no `image:` key, no CI workflow) while this is a prototype.

## Layout
- `app/src/cube.js`: pure helpers, unit tested.
- `app/src/main.js`: connection and UI.
- `app/build.mjs`: build and local dev server.
