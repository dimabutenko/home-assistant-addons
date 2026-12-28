#!/bin/sh
# Usage: ./run.sh <empty work folder>. Screenshots are written into it. Needs `npm run build` in ../../../web, nginx, Edge
# and `alloy validate` ($ALLOY, default: the installed one). The page is behind the repository nginx.conf (45-check).
here=$(cd "$(dirname "$0")" && pwd -W 2>/dev/null || pwd)
work=${1:?work folder}
mkdir -p "$work"
work=$(cd "$work" && pwd -W 2>/dev/null || pwd)
for scheme in light dark; do
  backend=$(sh "$here/../45-check/serve.sh" "$here/config" "$work/$scheme" | sed -n 's/backend PID //p')
  cp -r "$here/config/blocks" "$work/$scheme/config/"
  echo 'loki_process_dropped_lines_total{component_id="loki.process.journal",reason="health"} 7' > "$work/$scheme/metrics.txt"
  sleep 3
  node "$here/check.mjs" "$work" "$scheme"
  kill "$backend"
  nginx -p "$work/$scheme" -c nginx.conf -s stop
  sleep 1
done
