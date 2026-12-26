#!/bin/sh
# Usage: ./run.sh <empty work folder>. Screenshots are written into it. Needs `npm run build` in ../../../web, nginx,
# Edge and Alloy ($ALLOY). The page runs behind the repository nginx.conf (45-check); check.mjs tries one field of each kind and saves them.
here=$(cd "$(dirname "$0")" && pwd -W 2>/dev/null || pwd)
work=${1:?work folder}
mkdir -p "$work"
work=$(cd "$work" && pwd -W 2>/dev/null || pwd)
for scheme in light dark; do
  backend=$(sh "$here/../45-check/serve.sh" "$here/config" "$work/$scheme" | sed -n 's/backend PID //p')
  sleep 1
  node "$here/check.mjs" "$work" "$scheme"
  kill "$backend"
  nginx -p "$work/$scheme" -c nginx.conf -s stop
  sleep 1
done
