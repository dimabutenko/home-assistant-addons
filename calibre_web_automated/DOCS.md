# Calibre-Web Automated

## Installation and first run

1. Install and start the add-on.
2. Open `http://<home-assistant-address>:8084`.

The add-on keeps everything in the Home Assistant `media` folder and creates the folders on start:

| Folder | Content |
|---|---|
| `/media/calibre-automated/config` | application settings and database |
| `/media/calibre-automated/ingest` | drop new books here to import them |
| `/media/calibre-automated/library` | the Calibre library |

To use an existing library, copy it into `library` before the first start.

The login of a new installation is described in the
[upstream project](https://github.com/crocodilestick/Calibre-Web-Automated).

## Options

The add-on has no options. The host port (default `8084`) can be changed in the add-on network settings.
The user id and group id of the application (`1000`) and the time zone (`Europe/Warsaw`) are fixed.

## Data and backups

The data is in `/media`, not in the add-on data: include the `media` folder in your Home Assistant backups.

## How it works

The upstream image declares `/config`, `/cwa-book-ingest` and `/calibre-library` as volumes. The start script
`01-ha-links.sh` bind-mounts the folders above over them, which is why the add-on needs `SYS_ADMIN` and runs
with AppArmor disabled.

## Limitations

- No ingress: the app is opened on its own port.
- Only `aarch64` is supported.

## Support

[Issues in this repository](https://github.com/dimabutenko/home-assistant-addons/issues).
