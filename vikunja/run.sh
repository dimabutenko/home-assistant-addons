#!/bin/sh
# Spike start script (task 01): Vikunja in the background, nginx in the foreground.
set -e
export VIKUNJA_SERVICE_INTERFACE="127.0.0.1:3456"
export VIKUNJA_DATABASE_TYPE=sqlite
export VIKUNJA_DATABASE_PATH=/data/vikunja.db
export VIKUNJA_FILES_BASEPATH=/data/files
export VIKUNJA_SERVICE_ROOTPATH=/app/vikunja/
export VIKUNJA_CORS_ENABLE=false
mkdir -p /data/files
if [ ! -s /data/secret ]; then
  head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n' > /data/secret
  chmod 600 /data/secret
fi
export VIKUNJA_SERVICE_SECRET="$(cat /data/secret)"
/app/vikunja/vikunja &
exec nginx -g 'daemon off;'
