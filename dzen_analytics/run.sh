#!/bin/sh
# The container stops when either process does, so that Home Assistant can restart it.
# Stopping sends SIGQUIT: the STOPSIGNAL of the nginx base image.
python3 /opt/server.py &
server=$!
nginx -g 'daemon off;' &
nginx=$!
trap 'kill $server $nginx 2>/dev/null; wait; exit 0' TERM INT QUIT
wait -n
kill $server $nginx 2>/dev/null
exit 1
