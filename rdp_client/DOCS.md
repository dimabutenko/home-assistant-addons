# RDP Client

Turns the Home Assistant OS host into a thin client: the monitor plugged into the host's HDMI port shows
[Remmina](https://remmina.org/) full screen, and a USB keyboard and mouse plugged into the host drive it.
Connect to a Windows PC over RDP (or to anything with VNC) the same way as from a phone app.

No web gateway and nothing to install on the remote PC: the host talks RDP directly (FreeRDP inside Remmina).

## Requirements
- Home Assistant OS on a Raspberry Pi 5 (aarch64). Other aarch64 boards with a DRM/KMS display may work.
- A monitor connected **before** the add-on starts (a host reboot with the monitor attached may be needed).
- USB keyboard and mouse on the host.
- The remote PC must be reachable from the host's network (LAN or a site-to-site VPN).

## Use
1. Start the add-on. The Remmina window fills the monitor.
2. Type the PC's address into the field at the top (protocol `RDP`) and press Enter, or press `+` to save a
   connection profile (user, password, resolution, "Use client resolution" is a good default).
3. Remmina's "host key" is **Right Ctrl**:
   - `Right Ctrl + F` - toggle full screen
   - `Right Ctrl` (tap) - release the keyboard grab, e.g. to reach the toolbar
   - `Right Ctrl + F4` - disconnect
4. If Remmina is closed, it starts again after 2 s.

Profiles, saved passwords and settings live in the add-on's `/data` (kept across restarts and updates,
included in Home Assistant backups). Remmina runs without a system keyring, so saved passwords are stored
with Remmina's own encryption in that folder.

## Options
| Option | Default | Meaning |
|---|---|---|
| `keyboard_layout` | `us,ru` | X keyboard layouts for the local Remmina UI. Inside the RDP session Windows uses its own layout. |
| `keyboard_options` | `grp:alt_shift_toggle` | `setxkbmap` options (layout switch key). Empty = none. |
| `output_number` | `1` | Which connected video output to use when two monitors are connected. |
| `rotate_display` | `normal` | `normal`, `left`, `right`, `inverted`. |
| `screen_timeout` | `0` | Seconds of inactivity before the screen blanks; `0` = never. |

## Notes
- The X start-up (removing `/dev/tty0` for the start, replaying udev rules for input devices, picking the DRM
  card with a connected output) follows the [HAOSKiosk](https://github.com/puterboy/HAOS-kiosk) add-on.
- Only one add-on can own the HDMI output: do not run this together with HAOSKiosk.
- Audio of the RDP session is not forwarded to the host (not configured).
