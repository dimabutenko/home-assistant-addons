# Changelog

## 1.48.0.3

- Stopping, restarting and updating the add-on no longer waits 10 seconds and ends with a forced kill.
- The Reload button of the outdated-data notice opens the start page of the panel. In the iOS app, reloading in place
  could end in "404: Not Found".

## 1.48.0.2

- Every Home Assistant user has their own view settings on the same data: who they are in the Zenmoney account,
  theme and appearance, dashboard, columns, menu, remembered filters and hidden amounts. After the update everyone is
  asked once who they are.
- These settings are no longer transferred through Zenmoney's synchronization of settings.

## 1.48.0.1

- The data, including the Zenmoney token and settings, is kept by the add-on in `/data`: a cleared browser cache or a
  new device needs no new setup, and Home Assistant backups contain the data. Open the panel first in the browser that
  has your data: it is uploaded to the add-on once.
- A page with outdated data cannot save or send changes: it asks to be reloaded.

## 1.48.0

- DzenAnalytics 1.48.0. Changes since 1.43.2: counterparty directory with linking of operations, search across it and
  merging of duplicates, optional automatic linking, comparison of conflicting edits from two devices in the send
  queue, rule suggestions while editing, planned payments for the next month. Details:
  [upstream releases](https://github.com/DEADover/DzenAnalytics/releases).

## 1.43.2.1

- The application opens in the Home Assistant sidebar (ingress). The add-on now builds its own image from the
  upstream 1.43.2 source.
- The direct port `8000` is disabled by default. Data saved in the browser under the old address is not moved:
  make a backup file in the app before updating and restore it in the panel (see the documentation).

## 1.43.2

- DzenAnalytics 1.43.2 (upstream image). Changes since 1.35.0: copying a December plan to the next year, export of
  operations and annual budget reports to Excel/PDF, tags (breakdown by payee, tag tree, filters), category
  archiving, import of large Excel files, resumable sending of changes to Zenmoney and undo of bulk edits,
  chart next to accounts, and many fixes. Details: [upstream releases](https://github.com/DEADover/DzenAnalytics/releases).

## 1.35.0

- DzenAnalytics 1.35.0 (upstream image).
