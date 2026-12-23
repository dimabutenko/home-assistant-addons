# Changelog

## 0.1.2

- Exits with code 0 on a stop (SIGTERM) and stops at once instead of waiting for Remmina; before, the Supervisor would kill it after 10 s and show state "error". Not run on hardware.

## 0.1.1

- Base image Home Assistant base on alpine 3.23 -> 3.24. Not built or run yet: check that the apk packages (Remmina, FreeRDP 3, Xorg) still install.

## 0.1.0
- First version: X on the host's HDMI output, Openbox, Remmina 1.4 (FreeRDP 3) full screen and restarted when closed.
- Options: keyboard layout and switch key, output number, rotation, screen blank timeout.
- Remmina profiles and settings persist in `/data/home`.
