# Calibre-Web Automated

## Installation and first run

1. Install and start the add-on.
2. Open **Calibre-Web Automated** in the Home Assistant sidebar (ingress). The web UI has no direct port.

The add-on creates these folders on start:

| Folder | Content |
|---|---|
| `addon_configs/<id>_calibre_web_automated` | application settings and databases |
| `media/calibre-automated/ingest` | drop new books here to import them |
| `media/calibre-automated/library` | the Calibre library |

To use an existing library, copy it into `library` before the first start.

The login of a new installation is described in the
[upstream project](https://github.com/crocodilestick/Calibre-Web-Automated).

## Automatic login with the Home Assistant user

Ingress sends the Home Assistant user name in the `X-Remote-User-Name` header. In Calibre-Web Automated open the server settings, enable **Allow Reverse Proxy Authentication**, and set the header name to `X-Remote-User-Name`. A Home Assistant user then signs in as the Calibre-Web user with the same name (case does not matter); optionally let it create missing users. The application listens only inside the add-on, so the header reaches it only through ingress.

## OPDS catalog (KOReader and other reading apps)

In the reading app add the catalog `http://<home-assistant-address>:18084/opds` with the Calibre-Web user name and password. This port wipes the `X-Remote-User-Name` header, so it never logs anyone in automatically, and it answers nothing except `/opds` and `/kosync/`. Behind a public reverse proxy (HTTPS) forward only this port.

## KOReader sync (progress and reading statistics)

Create a sync password on the KOReader sync page of Calibre-Web Automated (sidebar), then on the reader:

- **Progress:** Tools -> Progress sync -> Custom sync server `http://<home-assistant-address>:18084/kosync`, then **Login** with the user name and the sync password.
- **Statistics:** add a WebDAV cloud storage with the address `http://<home-assistant-address>:18084/kosync/statistics`, the same user name and sync password. Then Reading statistics -> Settings -> Cloud sync and pick that storage. The first sync sends the whole history of the reader.

The port is plain HTTP: the passwords are not encrypted on the network.

## Options

The add-on has no options. The web UI is reachable only through Home Assistant ingress. Host port `18084` (can be changed in the network settings) serves the OPDS catalog and KOReader sync. The time zone is the one of Home Assistant.

## Data and backups

The settings and databases are part of the add-on backup; the add-on is stopped while they are copied. The books are in `media`: include the `media` folder in your Home Assistant backups.

## Upgrading from 4.0.8.x

Version 5.0.0 moves the settings out of `media/calibre-automated/config`, and the add-on does not move them itself. Turn automatic updates of the add-on off before the update, then:

1. Stop the add-on and back up `media/calibre-automated`.
2. Update the add-on; do not start it yet.
3. Copy the content of `media/calibre-automated/config` into `addon_configs/<id>_calibre_web_automated`, keeping file attributes (`cp -a`). Create the folder if it does not exist.
4. Delete `.cwa_ownership` from the copy, so that the application takes over the files again.
5. Start the add-on and check the log, the login, saving a book and the OPDS catalog.

Keep the old `config` folder until everything is checked.

## Limitations

- The web UI has no direct port. Only `/opds` and `/kosync/` are published (port `18084`).
- Only `aarch64` is supported.

## Support

[Issues in this repository](https://github.com/dimabutenko/home-assistant-addons/issues).
