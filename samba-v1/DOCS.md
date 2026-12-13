# SMBv1 Share

## Installation and first run

1. Create the folder `hikvision` inside the Home Assistant `media` folder.
2. Install and start the add-on. Ports `139` and `445` must be free on the host: stop other Samba add-ons or
   change their ports.
3. On the camera or recorder add network storage with these settings:

| Setting | Value |
|---|---|
| Server | Home Assistant address |
| Share | `hikvision_share` |
| Path on the host | `/media/hikvision` |
| Protocol | SMB/CIFS (SMB1) |
| User and password | not required (guest access) |
| Workgroup | `WORKGROUP` |

## Options

The add-on has no options. The settings are fixed in `smb.conf`; changing them needs a new add-on version.
The share reports a disk size of at most 512000 MB to clients.

## Security

- Guest access with write permission; files are written as `root`.
- The server listens on the `lo`, `eth0` and `wlan0` interfaces of the add-on.
- The add-on runs with `SYS_ADMIN` and with AppArmor disabled.

## Limitations

- Only `aarch64` is supported.

## Support

[Issues in this repository](https://github.com/dimabutenko/home-assistant-addons/issues).
