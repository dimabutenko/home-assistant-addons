#!/bin/sh
# Supervisor loop: guard -> Zigbee2MQTT -> restart with backoff. Never generates a configuration.
GUARD=/opt/addon/prestart.py
DELAY_MIN=10
DELAY_MAX=300
STABLE_SECONDS=300
export ZIGBEE2MQTT_DATA=/data

pid=""
stopping=0
on_term() {
    stopping=1
    [ -n "$pid" ] && kill -TERM "$pid" 2>/dev/null
}
trap on_term TERM INT

delay=$DELAY_MIN
while [ "$stopping" -eq 0 ]; do
    python3 -I "$GUARD"
    rc=$?
    if [ "$rc" -ne 0 ]; then
        # Pause first so that a Supervisor watchdog restart cannot spin on a refused start.
        echo "[run] ERROR: guard refused to start Zigbee2MQTT (exit $rc); waiting 60 s before exiting"
        sleep 60 &
        pid=$!
        wait "$pid"
        exit "$rc"
    fi

    started=$(date +%s)
    echo "[run] INFO: starting Zigbee2MQTT"
    (cd /app && exec node index.js) &
    pid=$!
    wait "$pid"
    rc=$?
    if [ "$stopping" -eq 1 ]; then
        wait "$pid" 2>/dev/null
        echo "[run] INFO: stopped"
        exit 0
    fi
    pid=""
    up=$(( $(date +%s) - started ))
    if [ "$up" -ge "$STABLE_SECONDS" ]; then
        delay=$DELAY_MIN
    fi
    level=WARNING
    [ "$rc" -ne 0 ] && level=ERROR
    echo "[run] $level: Zigbee2MQTT exited with code $rc after ${up}s (coordinator link down? check the VPN and that the Hutor server is stopped); restarting in ${delay}s"
    sleep "$delay" &
    pid=$!
    wait "$pid"
    pid=""
    delay=$(( delay * 2 ))
    [ "$delay" -gt "$DELAY_MAX" ] && delay=$DELAY_MAX
done
echo "[run] INFO: stopped"
