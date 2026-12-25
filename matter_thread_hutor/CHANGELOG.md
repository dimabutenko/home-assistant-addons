# Changelog

## 0.2.2

- The add-on's own log lines carry a level (`INFO`, `WARNING`, `ERROR`).

## 0.2.1
- MQTT broker options for hosts without a Supervisor MQTT service; a broker problem no longer stops the radio release.
- Entity ids are `hutor_` + the id on the Hutor server (history can be moved back).

## 0.2.0
- Starts automatically; stands by while the Hutor server is alive, releases the radio when it returns and takes it back when it is gone.
- Removed the `confirm_hutor_server_offline` option.

## 0.1.0
- First version: Thread border router, Matter server and MQTT bridge for the Hutor lamps and temperature sensors.
