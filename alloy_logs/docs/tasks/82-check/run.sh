#!/bin/sh
# Usage: ./run.sh <empty work folder>. Screenshots are written into it. Needs `npm run build` in ../../../web, nginx, Edge
# and `alloy validate` ($ALLOY, default: the installed one). The page is behind the repository nginx.conf (45-check).
# After the page the saved folder is expanded and validated once more, outside the backend.
here=$(cd "$(dirname "$0")" && pwd -W 2>/dev/null || pwd)
work=${1:?work folder}
mkdir -p "$work"
work=$(cd "$work" && pwd -W 2>/dev/null || pwd)
for scheme in light dark; do
  backend=$(sh "$here/../45-check/serve.sh" "$here/config" "$work/$scheme" | sed -n 's/backend PID //p')
  sleep 3
  mkdir -p "$work/$scheme/config/blocks" "$work/$scheme/expanded"
  cp "$here/config/blocks/"*.stages "$work/$scheme/config/blocks/"
  "$work/$scheme/backend.exe" expand "$work/$scheme/config" "$work/$scheme/running"
  node "$here/check.mjs" "$work" "$scheme"
  "$work/$scheme/backend.exe" expand "$work/$scheme/config" "$work/$scheme/expanded" &&
    "${ALLOY:-C:/Program Files/GrafanaLabs/Alloy/alloy-windows-amd64.exe}" validate "$work/$scheme/expanded" &&
    echo "validate of the expansion: passed"
  [ -e "$work/$scheme/config/blocks/app.stages" ] || echo "the definition is removed"
  kill "$backend"
  nginx -p "$work/$scheme" -c nginx.conf -s stop
  sleep 1
done
