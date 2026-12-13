# DzenAnalytics

## Installation and first run

1. Install and start the add-on.
2. Open `http://<home-assistant-address>:8000` (the **Open Web UI** button).
3. Load your data in one of two ways:
   - **Zenmoney API**: open Settings -> Data -> Zenmoney API, enter your token, then connect and sync.
     The upstream README describes how to get a token.
   - **CSV**: import a CSV export from Zenmoney. No token is needed.

The "sign in with Zenmoney" (OAuth) button is not available in the prebuilt image; use a token or CSV.

By default the dashboard only reads data. Sending changes back to Zenmoney has to be turned on in the app.

## Options

The add-on has no options. The host port (default `8000`) can be changed in the add-on network settings.

## Data and backups

According to the upstream project, all data, including the token, is stored in the browser (IndexedDB) and the
server only serves the application files. This means:

- a Home Assistant backup of the add-on does **not** contain your finance data;
- every browser and device has its own copy;
- opening the app under a different address or port starts with an empty storage.

## Limitations

- No ingress: the app is opened on its own port.
- Upstream documents no login for the web page. Keep the port inside your network.
- Only `aarch64` is enabled in this add-on.

## Support

Problems with the application: [DEADover/DzenAnalytics](https://github.com/DEADover/DzenAnalytics/issues).
Problems with the add-on: [this repository](https://github.com/dimabutenko/home-assistant-addons/issues).
