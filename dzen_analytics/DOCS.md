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

According to the upstream project, all data, including the token, is stored in the browser (IndexedDB) and the
server only serves the application files. This means:

- a Home Assistant backup of the add-on does **not** contain your finance data;
- every browser and device has its own copy;
- opening Home Assistant under a different address (local, external) starts with an empty storage.

To keep your settings, turn on **Settings -> Data -> settings on all devices** (they are then stored in
Zenmoney), or make a backup file in **Settings -> Data -> files and storage**.

### Moving from the direct port (versions up to 1.43.2)

The sidebar panel is a new address for the browser, so it starts empty. Before updating, make a backup file in
the app. After the update, restore it in the panel and enter the token again.

## Security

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
