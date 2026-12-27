#!/bin/sh
# Usage: ./run.sh <empty work folder>. Screenshots are written into it. Needs `npm run build` in ../../../web, nginx,
# Edge and Alloy ($ALLOY). A real Alloy with live debugging runs config/, behind the repository nginx.conf (45-check);
# check.mjs pushes made-up lines into it.
here=$(cd "$(dirname "$0")" && pwd -W 2>/dev/null || pwd)
work=${1:?work folder}
mkdir -p "$work"
work=$(cd "$work" && pwd -W 2>/dev/null || pwd)
alloy="${ALLOY:-C:/Program Files/GrafanaLabs/Alloy/alloy-windows-amd64.exe}"

"$alloy" run --server.http.listen-addr=127.0.0.1:12434 --storage.path="$work/data" --disable-reporting "$here/config" \
  > "$work/alloy.log" 2>&1 &
alloy_pid=$!
for _ in $(seq 60); do curl -sf http://127.0.0.1:12434/-/ready > /dev/null && break; sleep 0.5; done
backend=$(ALLOY_AT=127.0.0.1:12434 sh "$here/../45-check/serve.sh" "$here/config" "$work/page" | sed -n 's/backend PID //p')
trap 'kill $alloy_pid $backend 2> /dev/null; nginx -p "$work/page" -c nginx.conf -s stop' EXIT
sleep 1
for scheme in light dark; do node "$here/check.mjs" "$work" "$scheme"; done
echo "temporary body files of nginx: $(find "$work/page/temp" -type f | wc -l)"
echo "lines of the page in the backend log: $(grep -c 'made-up' "$work/page/backend.log")"
