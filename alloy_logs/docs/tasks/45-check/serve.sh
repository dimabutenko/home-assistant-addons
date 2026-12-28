#!/bin/sh
# Usage: ./serve.sh <config folder> <empty work folder>. Page: http://127.0.0.1:12430/pipeline/
# The repository nginx.conf in front of the built page (`npm run build` in ../../../web) and the backend; only the ports,
# the paths and the allow list are rewritten. 43-check/check.mjs and 44-check/check.mjs run against it with their configs.
# Health and counters are files of the work folder, served on 12433 in place of Alloy (ALLOY_AT=host:port: a real
# one instead); `alloy validate` of $ALLOY.
# Stop: kill the backend (PID printed) and `nginx -p <work folder> -c nginx.conf -s stop`.
set -e
here=$(cd "$(dirname "$0")" && pwd -W 2>/dev/null || pwd)
config=$(cd "${1:-$here/../43-check/config}" && pwd -W 2>/dev/null || pwd)
work=${2:?work folder}
mkdir -p "$work/logs" "$work/temp" "$work/config" "$work/running"
work=$(cd "$work" && pwd -W 2>/dev/null || pwd)
cp "$config"/*.alloy "$work/config/"
cp "$config"/*.alloy "$work/running/"
echo '[]' > "$work/components.json"
: > "$work/metrics.txt"
alloy_server="server { listen 127.0.0.1:12433; location = /-/reload { return 200; } \
location = /api/v0/web/components { default_type application/json; alias $work/components.json; } \
location = /metrics { default_type text/plain; alias $work/metrics.txt; } }"
sed -e "s#listen 12345;#listen 127.0.0.1:12430;#" -e "/allow 172.30.32.2;/d" -e "/^ *deny all;/d" \
  -e "s#/usr/share/alloy-graph#$here/../../../web/dist#g" -e "s#127.0.0.1:12347#127.0.0.1:12431#g" \
  -e "s#127.0.0.1:12346#${ALLOY_AT:-127.0.0.1:12433}#g" -e "s#/tmp/nginx.pid#nginx.pid#" -e "s#/tmp/nginx/#temp/#g" \
  -e "s#/dev/stderr#error.log#" \
  -e "s#include /etc/nginx/mime.types;#types { text/html html; text/javascript js; text/css css; image/svg+xml svg; font/woff2 woff2; }#" \
  -e "s#^http {#http {\n  $alloy_server#" "$here/../../../nginx.conf" > "$work/nginx.conf"
(cd "$here/../../../backend" && go build -o "$work/backend.exe" .)
flags=
[ "${EDITABLE:-1}" = 0 ] || flags=-editable
"$work/backend.exe" -listen 127.0.0.1:12431 -config "$work/config" -running "$work/running" $flags -backups "$work/backups" \
  -alloy "${ALLOY:-C:/Program Files/GrafanaLabs/Alloy/alloy-windows-amd64.exe}" -reload-url http://127.0.0.1:12433/-/reload \
  -alloy-url "http://${ALLOY_AT:-127.0.0.1:12433}" \
  > "$work/backend.log" 2>&1 &
echo "backend PID $!"
nginx -p "$work" -c nginx.conf > "$work/nginx.log" 2>&1 &
