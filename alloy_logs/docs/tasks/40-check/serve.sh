#!/bin/sh
# Usage: ./serve.sh <config folder> <empty work folder>. Page: http://127.0.0.1:12400/pipeline/
# Build first: `npm run build` in ../../../web. The configs are copied, check.mjs changes the copy.
# Stop: kill the backend (PID printed) and `nginx -p <work folder> -c nginx.conf -s stop`.
set -e
here=$(cd "$(dirname "$0")" && pwd -W 2>/dev/null || pwd)
config=$(cd "${1:-$here/../39-spike/config}" && pwd -W 2>/dev/null || pwd)
work=${2:?work folder}
mkdir -p "$work/logs" "$work/temp" "$work/config"
work=$(cd "$work" && pwd -W 2>/dev/null || pwd)
cp "$config"/*.alloy "$work/config/"
echo '[]' > "$work/components.json"
: > "$work/metrics.txt"
sed -e "s#DIST#$here/../../../web/dist#g" -e "s#WORK#$work#g" "$here/nginx.conf" > "$work/nginx.conf"
(cd "$here/../../../backend" && go build -o "$work/backend.exe" .)
"$work/backend.exe" -listen 127.0.0.1:12401 -config "$work/config" > "$work/backend.log" 2>&1 &
echo "backend PID $!"
nginx -p "$work" -c nginx.conf > "$work/nginx.log" 2>&1 &
