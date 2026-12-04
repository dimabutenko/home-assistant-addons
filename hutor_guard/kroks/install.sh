#!/bin/sh
# Install or update the watchdog on the Kroks router. Run on the router from the folder that holds these files.
# An existing /etc/config/hutor-watchdog is kept.
set -e
cd "$(dirname "$0")"

cp hutor-watchdog.sh /usr/sbin/hutor-watchdog
cp hutor-watchdog.init /etc/init.d/hutor-watchdog
chmod 755 /usr/sbin/hutor-watchdog /etc/init.d/hutor-watchdog
[ -f /etc/config/hutor-watchdog ] || cp hutor-watchdog.config /etc/config/hutor-watchdog
mkdir -p /etc/hutor-watchdog

for f in /usr/sbin/hutor-watchdog /etc/init.d/hutor-watchdog /etc/hutor-watchdog/; do
	grep -qxF "$f" /etc/sysupgrade.conf || echo "$f" >>/etc/sysupgrade.conf
done

/etc/init.d/hutor-watchdog enable
/etc/init.d/hutor-watchdog restart
sync
