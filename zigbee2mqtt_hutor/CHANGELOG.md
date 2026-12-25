# Changelog

## 0.2.1

- The add-on's own log lines carry a level (`INFO`, `WARNING`, `ERROR`).

## 0.2.0
- New option `restore_bundle` (masked): a base64 tar.gz with `configuration.yaml`, `coordinator_backup.json`,
  `database.db` and optional `state.json`, for hosts without SSH or Samba. Used only when `/data/configuration.yaml` does
  not exist yet (never overwrites); only those plain file names are accepted, at most 2 MB unpacked; files are written
  with mode 0600 and then pass the normal guard. The log reminds you to clear the option afterwards.
- `tools/make_restore_bundle.py` builds the string from a folder into a file.
- Documented use with the EMQX add-on through the MQTT override options.

## 0.1.0
- First version: a second Zigbee2MQTT 2.14.4 (the version of the Hutor backup) for the Hutor network through a
  network coordinator, next to the stock add-on.
- Fail-closed pre-start guard: refuses to start without the restored `configuration.yaml`, `coordinator_backup.json`
  and `database.db`, with `GENERATE` or malformed network settings, with a non-`tcp://` coordinator, with settings that
  differ from `coordinator_backup.json`, with the stock base topic, or until `confirm_hutor_server_offline` is set.
- Only MQTT connection, base topic, client id, frontend port and log level are patched in `configuration.yaml`.
  A backup of the critical files is made before the first start of each add-on version (`/data/backups`).
- Zigbee2MQTT restarts with backoff (10 s up to 5 min); `boot: manual`.
