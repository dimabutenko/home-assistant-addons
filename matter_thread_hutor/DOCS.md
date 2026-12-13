# Matter Thread Hutor

Temporary stand-in for the Hutor Home Assistant server: an OpenThread border router and a Matter server on Home that
drive the Hutor Thread network through its network radio (SLZB-MR1, `192.168.0.69:6638`) over the VPN, and publish the
lamps and temperature sensors to Home over MQTT discovery. No device is re-commissioned: the Thread settings and the
Matter fabric are restored from the Hutor backup.

## Isolation from Home's own Thread network
The add-on has its own network namespace (`host_network: false`): its `wpan0`, routes and ports are not visible to the
host or to the stock OpenThread Border Router add-on. No serial port, no published ports. It needs `NET_ADMIN`,
`/dev/net/tun` and IPv6 on the add-on network.

## Safety
Starts with Home (`boot: auto`). While the Hutor server answers on HTTP (80 or 4357) it stands by and does not touch
the radio. While running it checks every minute: after 2 answers it stops the border router and the Matter server
(entities become unavailable), after 10 silent checks it takes the radio back. It refuses to start (exit 78, reason in
the log) when `eth0` has no IPv6 or there is no restored data. Stop it by hand before long work on the Hutor Thread
network.

## Restore bundle
First start only: put `restore.tar.gz` (folders `thread/` = OTBR `/data/thread`, `matter/` = Matter Server storage) into
`/share/matter_thread_hutor/`. It is unpacked into the add-on data and deleted. It contains the network keys; never
commit it.

## Entities and history
The `key` of a node is the entity id the device had on the Hutor server; Home gets it with the `hutor_` prefix (Home has
look-alike sensors of its own): `light.hutor_living_room_lights_living_room`, `light.hutor_kitchen_lights_kitchen`,
`light.hutor_bedroom_lights_bedroom`, `sensor.hutor_bedroom_temperature_bedroom_temperature` / `_humidity` / `_battery`,
`sensor.hutor_living_room_temperature_living_room_temperature` / `_humidity` / `_battery`. Keep the keys as they are, so
that stripping the prefix gives the Hutor id when the history is moved back. The scroll buttons are not bridged.

## MQTT
Uses the Supervisor MQTT service; where there is none (Home), set `mqtt_server`, `mqtt_user`, `mqtt_password`.

## Options

| Option | Default | Meaning |
|---|---|---|
| `hutor_server` | `192.168.0.140` | Hutor server; while it answers, the add-on stands by |
| `rcp` | `192.168.0.69:6638` | Network radio of the Hutor Thread network |
| `mqtt_server`, `mqtt_user`, `mqtt_password` | empty | Broker override when the Supervisor has no MQTT service |
| `nodes` | five devices | Matter node `id`, entity `key` on the Hutor server, display `name` |

## Tested
2026-12-07 on a PC (amd64, Docker, only `NET_ADMIN` + TUN, IPv6 network) against the real radio: restore, all five
devices online, MQTT discovery and states, a command without errors, standby / release / take-back with a fake server.
Without IPv6 on `eth0` the devices are unreachable.
