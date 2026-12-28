#!/bin/sh
# Alloy Logs: runs Grafana Alloy with the *.alloy files of `config_dir` (/config, the add-on's own config folder). Nothing else is
# generated except an optional `logging` block for log_level. The files read LOKI_URL and JOURNAL_PATH from the environment (sys.env).
set -eu

OPTS=/data/options.json
LOKI_URL="$(jq -r '.loki_url' "$OPTS")"
CONFIG_DIR="$(jq -r '.config_dir // "/config"' "$OPTS")"
LOG_LEVEL="$(jq -r '.log_level // "info"' "$OPTS")"
LIVE_DEBUGGING="$(jq -r '.live_debugging != false' "$OPTS")"

JOURNAL_PATH=/var/log/journal
if [ ! -d "$JOURNAL_PATH" ] || [ -z "$(ls -A "$JOURNAL_PATH" 2>/dev/null)" ]; then
  JOURNAL_PATH=/run/log/journal
fi
export LOKI_URL JOURNAL_PATH

# BEGIN config folder
# The default of 0.3.x, a folder in the HA config, may still be stored in the options: it means /config now.
[ "${CONFIG_DIR%/}" = /homeassistant/alloy ] && CONFIG_DIR=/config
# END config folder

if ! ls "$CONFIG_DIR"/*.alloy >/dev/null 2>&1; then
  echo "ERROR: no *.alloy files in $CONFIG_DIR (/config is the add-on config folder). Copy the *.alloy files there."
  exit 1
fi

# Work on a copy: the log level is added as one more file, and Alloy sees an edit only after it was validated.
RUN_DIR=/tmp/alloy-config
rm -rf "$RUN_DIR" && mkdir -p "$RUN_DIR"
# stage.use is expanded into plain stages (blocks/ of the config folder); a file without it is copied as it is.
alloy-graph expand "$CONFIG_DIR" "$RUN_DIR" || { echo "ERROR: the Alloy config cannot be expanded"; exit 1; }
printf 'logging {\n  level = "%s"\n}\n' "$LOG_LEVEL" > "$RUN_DIR/zz-logging.alloy"
# BEGIN live debugging
# Not added when a file already has the block: Alloy refuses a second one.
if [ "$LIVE_DEBUGGING" = true ] && ! grep -qsE '^[[:space:]]*livedebugging([[:space:]{]|$)' "$RUN_DIR"/*.alloy; then
  printf 'livedebugging {\n  enabled = true\n}\n' >> "$RUN_DIR/zz-logging.alloy"
fi
# END live debugging

echo "INFO: Alloy Logs: config $CONFIG_DIR ($(ls "$RUN_DIR" | wc -l) files), journal $JOURNAL_PATH, Loki ${LOKI_URL%%\?*}"
alloy validate "$RUN_DIR" || { echo "ERROR: the Alloy config is not valid"; exit 1; }
# Alloy listens on 127.0.0.1:12346 only; nginx (nginx.conf) is the Ingress front on 12345. If either process dies the add-on stops, so the
# watchdog and the Supervisor restart it.
mkdir -p /tmp/nginx
# Backend of /pipeline/. It restarts on its own: the graph page must never restart the log collection. Saving files is allowed only for
# the default folder, the only one the add-on is meant to write to.
EDITABLE=false
[ "${CONFIG_DIR%/}" = /config ] && EDITABLE=true
while true; do
  alloy-graph -config "$CONFIG_DIR" -running "$RUN_DIR" -editable="$EDITABLE" || echo "WARNING: alloy-graph exited, restarting"
  sleep 5
done &
# The WAL of loki.write (lines survive a restart during a Loki outage) is experimental in Alloy: `alloy run` refuses it
# without the flag, `alloy validate` does not need it.
alloy run --stability.level=experimental --server.http.listen-addr=127.0.0.1:12346 --storage.path=/data/alloy --disable-reporting "$RUN_DIR" &
ALLOY_PID=$!
nginx -g 'daemon off;' &
NGINX_PID=$!
trap 'kill $ALLOY_PID $NGINX_PID 2>/dev/null; exit 0' TERM INT
while kill -0 "$ALLOY_PID" 2>/dev/null && kill -0 "$NGINX_PID" 2>/dev/null; do sleep 2; done
echo "ERROR: alloy or nginx exited"
kill "$ALLOY_PID" "$NGINX_PID" 2>/dev/null || true
exit 1
