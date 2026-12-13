# KoInsight

> The upstream project was archived on 2026-10-09: no new versions or fixes are expected.

## Installation and first run

1. Install and start the add-on.
2. Open `http://<home-assistant-address>:3000` (the **Open Web UI** button).

## Connecting KOReader

**Plugin (keeps data up to date)**

1. In KoInsight, download the plugin ZIP with the **KOReader Plugin** button in the main menu.
2. Extract it into the KOReader `plugins/` folder (the result is `plugins/koinsight.koplugin/`).
3. In KOReader open Tools -> KoInsight -> Configure KoInsight and enter
   `http://<home-assistant-address>:3000`. The reader must be able to reach this address.
4. Run the sync and reload the dashboard.

**Manual upload**

Copy `statistics.sqlite` from the KOReader `settings/` folder and use **Upload Statistics DB**. Repeat it
to bring in new data.

**Progress sync**

In KOReader open Tools -> Progress sync, set the custom server to the same address, register and log in.

## Options

The add-on has no options. The host port (default `3000`) can be changed in the add-on network settings.

## Data and backups

Data is stored in `/data/koinsight_data`, so it is part of the add-on backup.

## Limitations

- No ingress: the app is opened on its own port.
- Upstream documents no login for the dashboard. Keep the port inside your network.
- Book covers are not filled in automatically; pick them per book in the **Cover Selector** tab.
- Only `aarch64` is enabled in this add-on.

## Support and license

Upstream is archived, so problems with the add-on go to
[this repository](https://github.com/dimabutenko/home-assistant-addons/issues).
KoInsight is published under the MIT license.
