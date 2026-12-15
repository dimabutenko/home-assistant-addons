# Calibre-Web Automated

## Installation and first run

1. Install and start the add-on.
2. Open **Calibre-Web Automated** in the Home Assistant sidebar (ingress). The web UI has no direct port.

The add-on keeps everything in the Home Assistant `media` folder and creates the folders on start:

| Folder | Content |
|---|---|
| `/media/calibre-automated/config` | application settings and database |
| `/media/calibre-automated/ingest` | drop new books here to import them |
| `/media/calibre-automated/library` | the Calibre library |

To use an existing library, copy it into `library` before the first start.

The login of a new installation is described in the
[upstream project](https://github.com/crocodilestick/Calibre-Web-Automated).

## Automatic login with the Home Assistant user

Ingress sends the Home Assistant user name in the `X-Remote-User-Name` header. In Calibre-Web Automated open Admin -> Edit Basic Configuration -> Feature Configuration, enable **Allow Reverse Proxy Authentication**, and set the header name to `X-Remote-User-Name`. A Home Assistant user then signs in as the Calibre-Web user with the same name (case does not matter); optionally let it create missing users. Because the app trusts that header from anyone who reaches it, the add-on must stay without a published port.

## OPDS catalog (KOReader and other reading apps)

In the reading app add the catalog `http://<home-assistant-address>:18084/opds` with the Calibre-Web user name and password. This port wipes the `X-Remote-User-Name` header, so it never logs anyone in automatically, and it answers nothing except `/opds`. Behind a public reverse proxy (HTTPS) forward only this port.

## Options

The add-on has no options. The web UI is reachable only through Home Assistant ingress. Host port `18084` (can be changed in the network settings) serves only the OPDS catalog.
The user id and group id of the application (`1000`) and the time zone (`Europe/Warsaw`) are fixed.

## Data and backups

The data is in `/media`, not in the add-on data: include the `media` folder in your Home Assistant backups.

## How it works

The upstream image declares `/config`, `/cwa-book-ingest` and `/calibre-library` as volumes. The start script
`01-ha-links.sh` bind-mounts the folders above over them, which is why the add-on needs `SYS_ADMIN` and runs
with AppArmor disabled.

## Limitations

- The web UI has no direct port. Only `/opds` is published (port `18084`).
- Only `aarch64` is supported.

## Support

[Issues in this repository](https://github.com/dimabutenko/home-assistant-addons/issues).
