# Changelog

## 0.7.0

- **Back up the add-on before updating:** the database gets a new table, and going back to 0.6.1
  needs that backup.
- Progress sync records can be deleted in the web interface.
- The title, authors and series of a book can be edited.
- Highlights and book notes can be exported to Markdown, for one book or for all books.
- The statistics page shows reading streaks, pages per day and pages per month.
- Daily reading goal: set it on the books page; a ring shows today's reading time of all devices.
- The book page of a book being read shows the expected finish date.
- The books page shows a random highlight; it can be hidden.
- A custom cover set in KOReader for a book that had none is now sent. Reinstall the KOReader
  plugin to get this; everything else works with the old plugin.

## 0.6.1

- A cover is no longer lost when a new one fails to upload or download.
- Uploading a cover no longer closes the browser tab.
- A book with a damaged annotation date opens instead of showing a blank page.
- A failed cover search shows a message; a week without reading no longer shows `NaN`.
- No database changes. The KOReader plugin does not need to be reinstalled.

## 0.6.0

- The web interface fits a phone: books list, book page, calendar (tap a day to see what was
  read), progress syncs. The theme can be switched in the header. The desktop layout is unchanged.
- No database changes. The KOReader plugin does not need to be reinstalled.

## 0.5.0

- **Back up the add-on before updating:** the database gets a new table, and going back to 0.4.0
  needs that backup.
- New **Notes** tab on the book page: write, edit and delete your own notes about a book.
  Synchronization with KOReader does not change them; deleting a book deletes its notes.
- The KOReader plugin does not need to be reinstalled.

## 0.4.0

- **Back up the add-on before updating:** the database gets a new column, and going back to 0.3.1
  needs that backup.
- The books list, the book page and the statistics show the same progress: the position of the
  latest reading on any device, also when devices have different page counts.
- Books are marked "Reading" or "Read". The status can be set by hand, and the list can be filtered
  and sorted by it.
- "Total pages read" and the calendar page ranges are corrected.
- The KOReader plugin does not need to be reinstalled.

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
