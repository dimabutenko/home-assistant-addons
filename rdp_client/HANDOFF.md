# RDP Client - handoff

## Status (2026-12-04)
- 0.1.0 written. Built locally for `linux/arm64` (Docker Desktop, QEMU) from `ghcr.io/home-assistant/base:3.23`.
- Verified in the built image: all binaries present (Xorg, modesetting and libinput drivers, openbox, remmina 1.4.41
  with `remmina-plugin-rdp.so`, dbus-run-session, util-linux `mount`); the Openbox rule is merged into the stock rc.xml;
  the `kmsdev` line is inserted into xorg.conf; Remmina starts under Openbox on Xvfb and fills the screen without borders.
- NOT verified: start on real hardware (DRM card, /dev/tty0 hack, udev input tagging on HAOS), an actual RDP session.
  Target host: Hutor (Raspberry Pi 5, HAOS 18.5).

## Privileges and why
- `privileged: SYS_ADMIN` - remount `/dev` read-write to remove and later recreate `/dev/tty0` (X does not start while it exists in a container).
- `devices: /dev/dri/card0, card1, renderD128` - the display (on a Pi 5 the vc4 card with the HDMI connectors) and the GPU.
- `devices: /dev/input/event0..19`, `usb: true` - keyboard and mouse.
- `host_network: true` - udev in the container gets kernel uevents only in the host network namespace; also the
  same setup that HAOSKiosk uses and that is known to work on HAOS. The add-on listens on no port.
- No `homeassistant_api`, no ingress, AppArmor left at the default.

## Decisions
- Native RDP client instead of a browser kiosk plus a web RDP gateway: far less CPU/RAM on the host, no software on the PC.
- Remmina (GTK UI with saved profiles) instead of bare `xfreerdp`: the user picks the connection on screen like in a phone app.
- Restart loop around Remmina so the monitor never stays empty.

## Next step
Install on Hutor (local add-on or from the GitHub repository after a push), start it, read the add-on log,
then the user tests on site: picture on the monitor, keyboard and mouse, an RDP session to the Warsaw PC.
