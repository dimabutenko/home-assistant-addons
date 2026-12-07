#!/bin/sh
# Fail closed: check and restore first, only then start the border router.
# prestart waits while the Hutor server is alive; forward the stop signal to it.
node /opt/addon/prestart.js &
pid=$!
trap 'kill "$pid"; exit 0' TERM INT
wait "$pid" || { sleep 30; exit 78; }
trap - TERM INT
NETWORK_DEVICE="$(node -p "require('/data/options.json').rcp")"
export NETWORK_DEVICE
exec /init
