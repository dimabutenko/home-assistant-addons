# KoInsight

> The upstream project was archived on 2026-10-09. This add-on runs a maintained
> [fork](https://github.com/dimabutenko/KoInsight).

## Installation and first run

1. Install the add-on, set a **Password** on the Configuration tab (recommended) and start it.
2. Press **Open Web UI**. The web interface opens inside Home Assistant (ingress) and uses the
   Home Assistant login. Turn on **Show in sidebar** for a shortcut.

Port `3000` serves only KOReader: the plugin and progress sync. It has no web interface.

## Book notes

The **Notes** tab of a book keeps your own notes about it. They stay in KoInsight: they are not sent
to the reader, and synchronization does not change them. Deleting a book deletes its notes.

## Password

The password protects the KOReader plugin and the registration of sync accounts on port `3000`.
When it is empty, anyone who reaches the port can send data and create accounts. Restart the add-on
after changing it.

## Connecting KOReader

**Plugin (keeps data up to date)**

1. Download the plugin ZIP with the **KOReader Plugin** button in the KoInsight menu, or from
   `http://<home-assistant-address>:3000/api/plugin/download`.
2. Extract it into the KOReader `plugins/` folder (the result is `plugins/koinsight.koplugin/`).
   Replace an older copy of the plugin: it has no password field.
3. In KOReader open Tools -> KoInsight -> Configure KoInsight, enter
   `http://<home-assistant-address>:3000` and the password. The reader must be able to reach this
   address.
4. Run the sync and reload the dashboard.

**Manual upload**

Copy `statistics.sqlite` from the KOReader `settings/` folder and use **Upload Statistics DB** in the
web interface (up to 100 MB). Repeat it to bring in new data.

**Progress sync**

In KOReader open Tools -> Progress sync and set the custom server to
`http://<home-assistant-address>:3000`. A new account must be registered with the add-on password as
its password (any password works when the add-on has none). Existing accounts keep working.

## Options

| Option | Meaning |
| --- | --- |
| `password` | Password for the KOReader endpoints on port `3000`. Empty: no password. |

The host port (default `3000`) can be changed in the add-on network settings.

## Data and backups

Data is stored in `/data/koinsight_data`, so it is part of the add-on backup.

## Limitations

- Port `3000` is plain HTTP: the password is not encrypted on the network. Keep the port inside your
  network.
- Book covers come from the KOReader plugin when you synchronize (on suspend only the cover of the
  open book). A manual upload of `statistics.sqlite` carries no covers. A cover chosen in the
  **Cover Selector** tab is kept.
- Only `aarch64` is supported.

## Support and license

Report problems in [the add-on repository](https://github.com/dimabutenko/home-assistant-addons/issues).
KoInsight is published under the MIT license.
