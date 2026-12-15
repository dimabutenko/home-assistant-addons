# Changelog

## 4.0.8.1
* Home Assistant ingress: the web UI opens in the sidebar. A small nginx (port 8099) passes the ingress prefix to Calibre-Web as `X-Script-Name`. The direct port 8084 is removed: the app trusts the `X-Remote-User-Name` header for reverse-proxy login, which anyone could forge on an open port. Open the add-on only through the sidebar.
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