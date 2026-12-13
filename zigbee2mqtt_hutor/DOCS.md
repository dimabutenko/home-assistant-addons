# Zigbee2MQTT Hutor

A second, independent Zigbee2MQTT 2.14.4 (the version of the Hutor backup) for the Hutor country-house Zigbee network.
It runs next to the stock `Zigbee2MQTT` add-on and controls the Hutor **network coordinator** (SMLIGHT SLZB, adapter
`zstack`, `tcp://HOST:7638`) from a data set restored from the Hutor backup, without re-pairing any device.

## Safety model (fail closed)

Starting Zigbee2MQTT with network settings that differ from the ones the devices know can re-form the network and force
a re-pairing of every device. So the add-on never generates a configuration or a network. Before every start
`prestart.py` checks, and on any failure prints `REFUSED TO START: <reason>` and exits with code 78 (after a 60 s pause,
so a watchdog restart cannot spin):

- `/data/configuration.yaml`, `/data/coordinator_backup.json` and `/data/database.db` exist and are not empty;
- `serial.port` is a `tcp://HOST:PORT` URL and `serial.adapter` is set (not `auto`);
- `advanced.network_key` (16 bytes), `ext_pan_id` (8 bytes), `pan_id` and `channel` are real values, not `GENERATE`;
- they equal `network_key.key`, `extended_pan_id`, `pan_id` and `channel` of `coordinator_backup.json`;
- `base_topic` is not the stock `zigbee2mqtt`; an MQTT broker is known (options or the Supervisor MQTT service, never
  the broker written in the restored file);
- the option `confirm_hutor_server_offline` is `true`.

Only these keys of `configuration.yaml` are ever changed (idempotently, the rest of the file is kept; comments are not
kept because the file is rewritten as plain YAML): `mqtt.server/user/password/base_topic/client_id`, `frontend.enabled/port`,
`advanced.log_level`. Before the first start of each add-on version the critical files are copied to
`/data/backups/<UTC time>-v<version>/` (inside add-on backups too). Secrets (network key, MQTT password) live only in
`/data/configuration.yaml` on the host.

Zigbee2MQTT is supervised by `run.sh`: when it exits (for example the VPN or the TCP link to the coordinator dropped) it is
restarted after 10 s, doubling up to 5 min, reset after 5 min of stable running. The guard runs before each restart.
`boot` is `manual`: after a host reboot the add-on does not grab the coordinator by itself.

## Options

| Option | Default | Meaning |
|---|---|---|
| `confirm_hutor_server_offline` | `false` | Safety latch, set to `true` only when the real Hutor Zigbee2MQTT is stopped |
| `base_topic` | `zigbee2mqtt_hutor` | MQTT base topic (never `zigbee2mqtt`) |
| `frontend_port` | `8100` | Web frontend port inside the container. Keep equal to the host port mapping (Configuration > Network) |
| `log_level` | `info` | Zigbee2MQTT log level |
| `restore_bundle` | empty | Masked. Base64 tar.gz with the restore files, see "Restore without SSH". Clear it after the first start |
| `mqtt_server`, `mqtt_user`, `mqtt_password` | empty | Broker override, for example `mqtt://core-mosquitto:1883`. Empty = Supervisor MQTT service |

MQTT client id is fixed to `zigbee2mqtt_hutor`. The Home Assistant discovery prefix stays `homeassistant`; the devices are
different (other IEEE addresses), so entities do not collide with the stock instance. To tell them apart in Home Assistant,
give the Hutor devices a prefix in the Zigbee2MQTT frontend (rename, for example `Hutor Kitchen Temperature`, and
tick "Update Home Assistant entity ID"). The frontend has no ingress: open `http://<home-host>:8100`.

## Install side by side with the stock add-on

1. Add the repository `https://github.com/dimabutenko/home-assistant-addons` and install "Zigbee2MQTT Hutor". The stock
   add-on is not touched: its own `/data`, topic and port stay as they are.
2. Do not start it yet: the data must be restored first.

## Restore from the Hutor backup

From the Hutor backup take, from the stock add-on's data directory, `configuration.yaml`, `coordinator_backup.json`,
`database.db` (and `state.json` if present). Take them while the real Hutor Zigbee2MQTT is stopped, so the database is
consistent. Copy them into the data directory of this add-on over SSH (the path of an add-on's data on Home Assistant OS
is `/mnt/data/supervisor/addons/data/<slug>`, where the slug is shown in the add-on's URL; it is `<repo hash>_zigbee2mqtt_hutor`):

```
scp configuration.yaml coordinator_backup.json database.db [state.json] <user>@<ha-host>:/tmp/
ssh <user>@<ha-host>
sudo cp /tmp/configuration.yaml /tmp/coordinator_backup.json /tmp/database.db /mnt/data/supervisor/addons/data/<slug>/
sudo chmod 600 /mnt/data/supervisor/addons/data/<slug>/configuration.yaml
rm /tmp/configuration.yaml /tmp/coordinator_backup.json /tmp/database.db
```

### Restore without SSH (`restore_bundle`)

When the host has no SSH or Samba, deliver the files through the add-on options:

1. On a PC put `configuration.yaml`, `coordinator_backup.json`, `database.db` (and optionally `state.json`) into one folder
   and run `python tools/make_restore_bundle.py <folder> <output file>`. The base64 text goes to the output file only
   (it contains the network key: delete it after use).
2. Put the file's content into the `restore_bundle` option (for example through the Supervisor API).
3. On start, if `/data/configuration.yaml` does not exist yet, the bundle is unpacked into `/data` (mode 0600) and then
   goes through the normal guard. Only those exact file names are accepted (no paths, `..`, links or devices), at most
   2 MB unpacked, nothing is written if any check fails. If `/data/configuration.yaml` exists, the bundle is ignored and
   one line says so; an existing configuration is never overwritten.
4. After the first successful start clear the option: the secret should not stay in the add-on options.

### EMQX broker

To use the EMQX add-on on Home, set `mqtt_server` (for example `mqtt://<home-host>:1883`), `mqtt_user` and
`mqtt_password` in the options; the Supervisor MQTT service is then not needed.

Pre-start checklist:

1. The real Hutor Zigbee2MQTT is stopped (the SLZB socket accepts one client) and the VPN to Hutor is up.
2. The four files are in the add-on's data directory; the `serial.port` in `configuration.yaml` is reachable from the Home host.
3. Optionally compare `channel`, `pan_id`, `ext_pan_id`, `network_key` of `configuration.yaml` with
   `coordinator_backup.json` yourself; the add-on does exactly this at every start and refuses on a mismatch.
4. In the add-on options set `confirm_hutor_server_offline: true` (and the MQTT override if no broker add-on provides the
   service), then start it and read the log: `[guard] OK` then Zigbee2MQTT starting. `REFUSED TO START` names the problem.

## Hand the network back to the Hutor server

1. Stop this add-on (the coordinator accepts one client), set `confirm_hutor_server_offline` back to `false`.
2. Copy `configuration.yaml`, `database.db`, `coordinator_backup.json`, `state.json` back from this add-on's data
   directory to the Hutor Zigbee2MQTT data directory (this carries devices paired or renamed meanwhile). In the copied
   `configuration.yaml` restore `mqtt` (server, user, password, `base_topic: zigbee2mqtt`, no `client_id`) and `frontend.port`
   for the Hutor server: this add-on changed them.
3. Start the Hutor Zigbee2MQTT. Remove the retained `zigbee2mqtt_hutor/#` topics and the Hutor devices from Home if they
   are no longer wanted.

## Notes

- Not verified on a real host yet: the image build and a start against the real coordinator.
- `mqtt:want` (not `need`) so that the add-on installs without an MQTT broker add-on when the options carry the broker.
