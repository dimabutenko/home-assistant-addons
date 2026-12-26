#!/bin/sh
# Usage: ./run.sh <empty work folder>. Screenshots are written into it. Needs `npm run build` in ../../../web, nginx,
# Edge and Alloy ($ALLOY). A real Alloy runs the configs of 49-check, behind the repository nginx.conf (45-check).
here=$(cd "$(dirname "$0")" && pwd -W 2>/dev/null || pwd)
work=${1:?work folder}
mkdir -p "$work/alloy"
work=$(cd "$work" && pwd -W 2>/dev/null || pwd)
alloy="${ALLOY:-C:/Program Files/GrafanaLabs/Alloy/alloy-windows-amd64.exe}"
cp "$here"/../49-check/config/*.alloy "$work/alloy/"

start() {
  "$alloy" run --server.http.listen-addr=127.0.0.1:12434 --storage.path="$work/data" --disable-reporting "$work/alloy" \
    > "$work/alloy-$1.log" 2>&1 &
  alloy_pid=$!
  for _ in $(seq 60); do curl -sf http://127.0.0.1:12434/-/ready > /dev/null && return; sleep 0.5; done
  echo "Alloy is not ready, see $work/alloy-$1.log"
}

backend=$(ALLOY_AT=127.0.0.1:12434 sh "$here/../45-check/serve.sh" "$here/../49-check/config" "$work/page" | sed -n 's/backend PID //p')
trap 'kill $alloy_pid $backend 2> /dev/null; nginx -p "$work/page" -c nginx.conf -s stop' EXIT

printf 'livedebugging {\n  enabled = true\n}\n' > "$work/alloy/live.alloy"
start on
for scheme in light dark; do node "$here/check.mjs" "$work" "$scheme"; done
kill $alloy_pid
wait $alloy_pid 2> /dev/null
rm "$work/alloy/live.alloy"
start off
node "$here/check.mjs" "$work" off
