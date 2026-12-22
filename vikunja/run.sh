#!/bin/sh
# Vikunja in the background, nginx in the foreground. Paths can be overridden for local tests.
set -e
DATA_DIR="${DATA_DIR:-/data}"
RUN_DIR="${RUN_DIR:-/run/vikunja}"
APP_DIR="${APP_DIR:-/app/vikunja}"
NGINX_CONF="${NGINX_CONF:-/etc/nginx/nginx.conf}"
AUTOLOGIN_JS="${AUTOLOGIN_JS:-/app/autologin.js}"

export VIKUNJA_SERVICE_INTERFACE="127.0.0.1:3456"
export VIKUNJA_DATABASE_TYPE=sqlite
export VIKUNJA_DATABASE_PATH="$DATA_DIR/vikunja.db"
export VIKUNJA_FILES_BASEPATH="$DATA_DIR/files"
export VIKUNJA_SERVICE_ROOTPATH="$APP_DIR/"
export VIKUNJA_CORS_ENABLE=false
# Registration is closed: the only account is the auto sign-in user created below.
export VIKUNJA_SERVICE_ENABLEREGISTRATION=false
mkdir -p "$DATA_DIR/files" "$RUN_DIR"
umask 077

if [ ! -s "$DATA_DIR/secret" ]; then
  head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n' > "$DATA_DIR/secret"
fi
VIKUNJA_SERVICE_SECRET="$(cat "$DATA_DIR/secret")"
export VIKUNJA_SERVICE_SECRET

# First start: create the single auto sign-in user. Credentials only in $DATA_DIR/autologin.
if [ ! -s "$DATA_DIR/autologin" ]; then
  AL_USER="homeassistant"
  AL_PASS="$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')"
  printf 'AL_USER=%s\nAL_PASS=%s\n' "$AL_USER" "$AL_PASS" > "$DATA_DIR/autologin"
  if ! "$APP_DIR/vikunja" user create -u "$AL_USER" -e "$AL_USER@vikunja.local" -p "$AL_PASS" >"$RUN_DIR/create.log" 2>&1; then
    rm -f "$DATA_DIR/autologin"
    echo "ERROR: creating the auto sign-in user failed:" >&2
    sed "s/$AL_PASS/***/g" "$RUN_DIR/create.log" >&2
    exit 1
  fi
  echo "Auto sign-in user created."
fi
. "$DATA_DIR/autologin"

# nginx fragments generated from the credentials and the injected script (kept out of /data and the image).
# Hex password and fixed user name: safe inside a JSON string and an nginx quoted string.
printf 'proxy_set_body \x27{"username":"%s","password":"%s","long_token":true}\x27;\n' "$AL_USER" "$AL_PASS" > "$RUN_DIR/login-body.conf"
printf 'sub_filter \x27</head>\x27 \x27<script>%s</script></head>\x27;\n' "$(tr -d '\r\n' < "$AUTOLOGIN_JS")" > "$RUN_DIR/inject.conf"
chmod 600 "$RUN_DIR/login-body.conf"

"$APP_DIR/vikunja" &
exec nginx -c "$NGINX_CONF" -g 'daemon off;'
