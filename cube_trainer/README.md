# Cube Trainer

A Home Assistant add-on for practising with a Bluetooth smart cube. The page runs in your browser
and talks to the cube through the Bluetooth of the phone or computer you opened it on. The Home
Assistant server needs no Bluetooth adapter.

Version 0.1.0 is a prototype: it connects the cube, shows its state and lists the moves.

## Requirements
- Home Assistant opened over **HTTPS**.
- A GAN smart cube (the prototype targets the GAN 12 ui FreePlay).
- A browser with Web Bluetooth: Chrome or Edge on Windows, macOS or Android; Bluefy on iPhone.
  The Home Assistant companion app, Safari and Firefox are not expected to work.

## Cube MAC address
The cube data is encrypted with its MAC address. Chrome can detect it automatically when
`chrome://flags/#enable-experimental-web-platform-features` is enabled. Otherwise type it under
"Cube MAC address". It is remembered by that browser.

## Development
In `app/`: `npm ci`, `npm test`, `npm run serve` (then open http://localhost:8099).

## Third-party code
[gan-web-bluetooth](https://github.com/afedotov/gan-web-bluetooth) (MIT).
