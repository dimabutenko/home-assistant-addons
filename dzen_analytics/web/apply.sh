#!/bin/sh
# Add the server storage to the upstream source. Usage: apply.sh <upstream source directory>
# Fails when upstream changed something the add-on relies on (see the add-on's ARCHITECTURE.md).
set -eu
web=$(cd "$(dirname "$0")" && pwd)
cd "$1"
sha256sum -c "$web/db.ts.sha256"
patch -p1 -F0 < "$web/upstream.patch"
mv src/lib/db.ts src/lib/db.browser.ts
cp "$web/db.ts" "$web/serverDb.ts" "$web/serverStorage.ts" "$web/codec.ts" src/lib/
cp "$web/boot.ts" src/boot.ts
others=$(grep -rlE 'indexedDB\.[a-zA-Z]+\(|from "idb"' src --include='*.ts' --include='*.tsx' \
  | grep -vE '\.test\.tsx?$|^src/lib/(db\.browser|serverStorage)\.ts$|^src/hooks/useProfiles\.ts$' || true)
if [ -n "$others" ]; then
  echo "IndexedDB is used outside the replaced storage layer: $others" >&2
  exit 1
fi
