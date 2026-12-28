# Calibre-Web Automated

## Installation and first run

1. Install and start the add-on.
2. Open **Calibre-Web Automated** in the Home Assistant sidebar (ingress).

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

Ingress sends the Home Assistant user name in the `X-Remote-User-Name` header. In Calibre-Web Automated open the server settings, enable **Allow Reverse Proxy Authentication**, and set the header name to `X-Remote-User-Name`. A Home Assistant user then signs in as the Calibre-Web user with the same name (case does not matter); optionally let it create missing users. The header is accepted only through ingress; port `18084` wipes it. Keep this header name: with another one, anybody who reaches the port could sign in without a password.

## Access without Home Assistant

Host port `18084` serves the whole application: web UI, OPDS catalog and KOReader sync. It never signs anybody in automatically: every user needs a CWA password or, for sync, a sync password. Sidebar access through Home Assistant works as before.

To use your own domain, point it in a reverse proxy with HTTPS to `http://<home-assistant-address>:18084`, at the root of the domain (not under a path), and pass the `Host` and `X-Forwarded-Proto` headers. The domain must differ from the one of Home Assistant.

**Before you publish it**, in Calibre-Web Automated:

- change the password of `admin` if it is still the initial one;
- set a password for your own user: a user created by the Home Assistant login has none;
- turn off public registration and anonymous browsing.

Without a reverse proxy the port is plain HTTP: passwords are not encrypted on the network.

## CWA KOReader plugin

1. Open CWA **by your domain** (or `http://<home-assistant-address>:18084`), not from the Home Assistant sidebar, and download the plugin from the KOReader page. The download carries the address it was downloaded from; one taken from the sidebar has an address that the reader cannot open.
2. Copy it to the reader as the page describes, and restart KOReader.
3. Accept the pairing offer (or Tools -> CWA), and approve the code on the pairing page.

## OPDS catalog (KOReader and other reading apps)

In the reading app add the catalog `http://<home-assistant-address>:18084/opds` (or `https://<your-domain>/opds`) with the Calibre-Web user name and password.

## KOReader sync without the plugin (progress and reading statistics)

Create a sync password on the KOReader sync page of Calibre-Web Automated (sidebar), then on the reader:

- **Progress:** Tools -> Progress sync -> Custom sync server `http://<home-assistant-address>:18084/kosync`, then **Login** with the user name and the sync password.
- **Statistics:** add a WebDAV cloud storage with the address `http://<home-assistant-address>:18084/kosync/statistics`, the same user name and sync password. Then Reading statistics -> Settings -> Cloud sync and pick that storage. The first sync sends the whole history of the reader.

## Options

The add-on has no options. The web UI is in the Home Assistant sidebar; host port `18084` (can be changed in the network settings) serves the same application without Home Assistant. The time zone is the one of Home Assistant.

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

- Only `aarch64` is supported.

## Support

[Issues in this repository](https://github.com/dimabutenko/home-assistant-addons/issues).
