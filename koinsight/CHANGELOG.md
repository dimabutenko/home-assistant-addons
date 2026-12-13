# Changelog

## 0.3.1

- The KOReader plugin sends book covers to KoInsight. A cover chosen in the web interface is kept.
- The plugin sync no longer fails while Wi-Fi is still connecting.
- Reading time over 24 hours is shown correctly.
- Reinstall the KOReader plugin to get the covers and the Wi-Fi fix.

## 0.3.0

- The add-on runs the image of our fork `dimabutenko/KoInsight`; the upstream project is archived.
- The web interface opens through Home Assistant ingress. Port 3000 serves only KOReader.
- New optional `password` option for the KOReader endpoints. Reinstall the KOReader plugin to get its
  password field.
- CORS headers removed, dependencies and base image updated, Node.js 26.

## v0.2.3

- KoInsight v0.2.3; the image is now `ghcr.io/ko-insight/koinsight`.
