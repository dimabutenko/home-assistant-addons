#!/bin/sh
# Vikunja in the background, nginx in the foreground. Paths can be overridden for local tests.
set -e
DATA_DIR="${DATA_DIR:-/data}"
RUN_DIR="${RUN_DIR:-/run/vikunja}"
APP_DIR="${APP_DIR:-/app/vikunja}"
NGINX_CONF="${NGINX_CONF:-/etc/nginx/nginx.conf}"
AUTOLOGIN_JS="${AUTOLOGIN_JS:-/app/autologin.js}"
OPTIONS_FILE="${OPTIONS_FILE:-$DATA_DIR/options.json}"
HA_USERS="${HA_USERS:-/app/ha_users.py}"
PYTHON="${PYTHON:-python3}"

# Option autologin (default true). Busybox-only parsing: the file is a flat JSON object written by the Supervisor.
AUTOLOGIN=true
if [ -f "$OPTIONS_FILE" ] && grep -Eq '"autologin"[[:space:]]*:[[:space:]]*false' "$OPTIONS_FILE"; then
  AUTOLOGIN=false
fi

export VIKUNJA_SERVICE_INTERFACE="127.0.0.1:3456"
export VIKUNJA_DATABASE_TYPE=sqlite
export VIKUNJA_DATABASE_PATH="$DATA_DIR/vikunja.db"
export VIKUNJA_FILES_BASEPATH="$DATA_DIR/files"
export VIKUNJA_SERVICE_ROOTPATH="$APP_DIR/"
export VIKUNJA_CORS_ENABLE=false
# All sign-ins come from one address (nginx and ha_users.py): the default of 10 per minute is too low.
export VIKUNJA_RATELIMIT_NOAUTHLIMIT=60
# Auto sign-in on: registration is closed, ha_users.py creates an account per Home Assistant user.
# Auto sign-in off: registration is open so the person can create an account (reachable through ingress only).
if [ "$AUTOLOGIN" = true ]; then
  export VIKUNJA_SERVICE_ENABLEREGISTRATION=false
else
  export VIKUNJA_SERVICE_ENABLEREGISTRATION=true
fi
mkdir -p "$DATA_DIR/files" "$RUN_DIR"
umask 077

if [ ! -s "$DATA_DIR/secret" ]; then
  head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n' > "$DATA_DIR/secret"
fi
VIKUNJA_SERVICE_SECRET="$(cat "$DATA_DIR/secret")"
export VIKUNJA_SERVICE_SECRET

if [ "$AUTOLOGIN" = true ]; then
  # Read access of the accounts other than the owner's (option shared_project_id, 0 = none).
  SHARED_PROJECT_ID=1
  if [ -f "$OPTIONS_FILE" ]; then
    ID="$(sed -n 's/.*"shared_project_id"[[:space:]]*:[[:space:]]*\([0-9][0-9]*\).*/\1/p' "$OPTIONS_FILE")"
    SHARED_PROJECT_ID="${ID:-1}"
  fi
  # nginx fragments (kept out of /data and the image): the injected script, and nothing to switch off.
  printf 'sub_filter \x27</head>\x27 \x27<script>%s</script></head>\x27;\n' "$(tr -d '\r\n' < "$AUTOLOGIN_JS")" > "$RUN_DIR/inject.conf"
  : > "$RUN_DIR/login.conf"
  # ha_users.py fills in the password of an email change
  printf 'proxy_pass http://127.0.0.1:3457;\n' > "$RUN_DIR/email.conf"
  # only the owner creates projects
  printf 'auth_request /_owner;\nerror_page 403 = @owner_only;\n' > "$RUN_DIR/owner.conf"
  DATA_DIR="$DATA_DIR" APP_DIR="$APP_DIR" SHARED_PROJECT_ID="$SHARED_PROJECT_ID" "$PYTHON" "$HA_USERS" &
else
  echo "INFO: Auto sign-in is off: normal Vikunja login."
  # /_autologin answers 404 and nothing is injected into the pages.
  printf 'return 404;\n' > "$RUN_DIR/login.conf"
  : > "$RUN_DIR/inject.conf"
  : > "$RUN_DIR/owner.conf"
  printf 'proxy_pass http://127.0.0.1:3456;\n' > "$RUN_DIR/email.conf"
fi

"$APP_DIR/vikunja" &
exec nginx -c "$NGINX_CONF" -g 'daemon off;'
