#!/bin/sh
# Usage: ALLOY=<patched alloy.exe> ./run.sh <empty work folder>. Screenshots are written into it. Needs `npm run build` in
# ../../../web, nginx and Edge. A patched Alloy (../../../alloy-patches) runs the made-up config, the page is behind the
# repository nginx.conf (45-check). The running copy is the expansion of the config, made by the backend.
here=$(cd "$(dirname "$0")" && pwd -W 2>/dev/null || pwd)
work=${1:?work folder}
mkdir -p "$work"
work=$(cd "$work" && pwd -W 2>/dev/null || pwd)
: "${ALLOY:?patched alloy binary}"
export ALLOY
for scheme in light dark; do
  backend=$(ALLOY_AT=127.0.0.1:12438 sh "$here/../45-check/serve.sh" "$here/config" "$work/$scheme" | sed -n 's/backend PID //p')
  cp -r "$here/config/blocks" "$work/$scheme/config/"
  "$work/$scheme/backend.exe" expand "$work/$scheme/config" "$work/$scheme/running"
  "$ALLOY" run --server.http.listen-addr=127.0.0.1:12438 --storage.path="$work/$scheme/alloy-data" --disable-reporting \
    "$work/$scheme/running" > "$work/$scheme/alloy.log" 2>&1 &
  alloy=$!
  sleep 3
  node "$here/check.mjs" "$work" "$scheme"
  kill "$alloy" "$backend"
  nginx -p "$work/$scheme" -c nginx.conf -s stop
  sleep 1
done
