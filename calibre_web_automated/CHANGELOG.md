# Changelog

## 5.0.2

- The host port `18084` now serves the whole application, so the CWA KOReader plugin works and a domain of its own can point to it. It asks for a CWA password; before you publish it, read "Access without Home Assistant" on the Documentation tab.

## 5.0.1

- The host port `18084` also serves KOReader sync (`/kosync`): reading progress and reading statistics. Version 4.0.8.2 had closed it.
- Repeated nginx warnings about a duplicate `Date` header are no longer logged.

## 5.0.0

**Manual step when upgrading from 4.0.8.x:** settings are not moved automatically. Turn off automatic updates and follow "Upgrading from 4.0.8.x" on the Documentation tab.

- Calibre-Web Automated 5.0.0 with its own process supervisor.
- Settings and databases are in the add-on configuration folder and in the add-on backup (the add-on is stopped during a backup). Books stay in `media/calibre-automated`.
- The add-on no longer needs the `SYS_ADMIN` privilege and runs with AppArmor enabled.
- The application listens only inside the add-on; other containers cannot reach it around ingress.
- The time zone follows Home Assistant. The application runs with the default user id of the image.

## 4.0.8.4

- The add-on's own log lines carry a level (`INFO`, `WARNING`, `ERROR`).

## 4.0.8.3
* The default host port of the OPDS-only catalog is now `18084`: `8084` is used by the EMQX add-on (WebSocket Secure) on host networking and CWA could not start. If you set `8084` by hand, change it.

## 4.0.8.2
* Home Assistant ingress: the web UI opens in the sidebar. A small nginx (port 8099) passes the ingress prefix to Calibre-Web as `X-Script-Name`. The web UI and the login are reachable only through the sidebar (ingress): CWA trusts the `X-Remote-User-Name` header for reverse-proxy login, which anyone could forge on an open port. Host port 8084 now serves **only `/opds`** (reading apps such as KOReader), always with the CWA user name and password: nginx wipes the login header there and refuses every other path.
* Upstream CWA is unchanged (4.0.8); the fourth number is the add-on revision.

## 4.0.8
* Updated Calibre-Web Automated (CWA) image to version 4.0.8

## 4.0.6
* Updated Calibre-Web Automated (CWA) image to version 4.0.6

## 4.0.5
* Updated Calibre-Web Automated (CWA) image to version 4.0.5
* Aligned addon version with original package version for consistency

## 1.0.3
* Updated Calibre-Web Automated (CWA) image to version 4.0.4

## 1.0.2
* Updated Calibre-Web Automated (CWA) image to latest version

## 1.0.1
* Added custom addon icon and logo for better presentation in the Home Assistant store.

## 1.0.0
* Initial release
* Set up GitHub Actions for automatic builds
* Added addon logo and icon
* Configured storage to use `/share/calibre-automated/` via `mount --bind`