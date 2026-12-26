#!/bin/sh
# Usage: ./serve.sh <config folder> <empty work folder>. Page: http://127.0.0.1:12398/pipeline/
# As ../serve.sh, on other ports. Build first: `npm install` in .., then `npx ng build` here.
# Stop: kill the backend (PID printed) and `nginx -p <work folder> -c nginx.conf -s stop`.
set -e
here=$(cd "$(dirname "$0")" && pwd -W 2>/dev/null || pwd)
config=$(cd "${1:-$here/../../config}" && pwd -W 2>/dev/null || pwd)
work=${2:?work folder}
mkdir -p "$work/logs" "$work/temp"
sed -e "s#DIST#$here/dist#g" -e 's/12390/12398/g' -e 's/12391/12399/g' "$here/../../nginx.conf" > "$work/nginx.conf"
(cd "$here/../../../../../backend" && go build -o "$work/backend.exe" .)
"$work/backend.exe" -listen 127.0.0.1:12399 -config "$config" > "$work/backend.log" 2>&1 &
echo "backend PID $!"
nginx -p "$work" -c nginx.conf > "$work/nginx.log" 2>&1 &
