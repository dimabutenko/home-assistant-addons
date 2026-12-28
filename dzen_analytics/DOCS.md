# DzenAnalytics

## Installation and first run

1. Install and start the add-on.
2. Press **Open Web UI**, or turn on **Show in sidebar**.
3. Load your data in one of two ways:
   - **Zenmoney API**: open Settings -> Data -> Zenmoney API, enter your token, then connect and sync.
     The upstream README describes how to get a token.
   - **CSV**: import a CSV export from Zenmoney. No token is needed.

The "sign in with Zenmoney" (OAuth) button is not available; use a token or CSV.

By default the dashboard only reads data. Sending changes back to Zenmoney has to be turned on in the app.

## Options

The add-on has no options.

Direct access without ingress is disabled. To enable it, set a host port for `8000/tcp` in the add-on
network settings.

## Data and backups

In the sidebar panel all data, including the Zenmoney token and settings, is kept by the add-on in `/data`. A cleared
browser cache or another device needs no new setup.

- **First start after updating from 1.48.0 or older:** open the panel first in the browser that has your data. While
  the add-on holds no token and no operations, such a browser uploads everything it has, once.
- **Several users:** the data is shared, view settings are kept for each Home Assistant user: the answer to "Who are
  you in this account?", hiding of other participants' personal accounts, off-balance accounts, theme and appearance,
  dashboard, columns, menu, table views, remembered filters, hidden amounts and the tour. A user without an own
  setting gets the one stored before; "Who are you" is asked from every user. The application's synchronization of
  settings through Zenmoney does not carry these settings in the sidebar panel.
  This is convenience, not access control: everyone who can open the panel can read and change all data.
- **Several devices:** a page whose data was changed elsewhere cannot save or send anything. It asks to be reloaded,
  and reloads by itself when you return to it. If two devices change something at the same moment, the second one
  has to repeat its last action.
- **Without a connection to Home Assistant** the panel cannot be opened or save changes.
- **Home Assistant backups** contain the data. The token is stored there unencrypted: encrypt backups that leave your
  home.

The direct port has no login, so it does not use the add-on storage: there the data stays in the browser (IndexedDB),
as upstream does. Make backup files in **Settings -> Data -> files and storage** if you use it.

## Security

Everyone who can open the panel (Home Assistant administrators) sees the data.

With ingress the application runs under the Home Assistant address, so its code can reach what the browser
stores for Home Assistant, including your login session. This is true for every ingress add-on: install and
update it only if you trust the upstream project.

## Limitations

- The offline cache (service worker) is off in the sidebar panel.
- Upstream documents no login for the web page. If you enable the direct port, keep it inside your network.
- Only `aarch64` is enabled in this add-on.

## Support

Problems with the application: [DEADover/DzenAnalytics](https://github.com/DEADover/DzenAnalytics/issues).
Problems with the add-on: [this repository](https://github.com/dimabutenko/home-assistant-addons/issues).
