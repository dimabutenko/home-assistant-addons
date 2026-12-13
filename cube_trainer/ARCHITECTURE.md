# Cube Trainer: architecture

## Goal
A smart cube trainer served through Home Assistant ingress: scrambles, timer, solve history,
stage analysis and algorithm training. Own name and design.

## Decisions
- **Bluetooth lives in the browser** (Web Bluetooth). The add-on never touches the server's Bluetooth.
- **Static page** built with esbuild (plain JavaScript, no framework), served by a small Node
  server without dependencies (`app/server.js`). It accepts only the ingress address and stores
  data in `/data`; solve history will go there too.
- **gan-web-bluetooth 3.0.2** (MIT, on npm) for the cube protocol. The GAN 12 ui FreePlay uses
  its Gen2 protocol. `smartcube-web-bluetooth` (more brands) is the candidate if other cubes are
  needed; it is not published on npm.
- **MAC address**: typed once, or detected by the library where the browser allows it. After the
  cube state decodes correctly it is saved in `/data/cube.json` and offered to every browser.
  One cube is supported.
- **Local build** by the Supervisor (no `image:` key, no CI workflow) while this is a prototype.

## Layout
- `app/src/cube.js`: pure helpers, unit tested.
- `app/src/main.js`: connection and UI.
- `app/server.js`: web server and cube address storage.
- `app/build.mjs`: build.
