#!/bin/sh
# hutor-watchdog: staged recovery of the mobile uplink on the Kroks router (installed as /usr/sbin/hutor-watchdog).
#
# The vendor daemon (kroks-dev-modem) already reconnects and power-cycles the modem within the first minutes of an
# outage, so the first step here comes much later (10 min) to stay out of its way.
#
# Steps while offline: restart interface -> reset modem and restart modem services -> power-cycle the modem ->
# reboot the SIM injector -> reboot the router (with back-off) -> restore the last known-good config -> factory reset.
# Factory reset needs factory_enabled=1 AND a fresh heartbeat from the Pi saying it can re-provision the router.
#
# dry_run=1 only logs what would be done. Test overrides: HW_UCI_DIR, HW_DIR, HW_RUN, HW_DRY_RUN=1,
# and the file $HW_RUN/hutor-watchdog.force_offline.

DIR=${HW_DIR:-/etc/hutor-watchdog}
RUN=${HW_RUN:-/tmp}
STATE="$DIR/state"
LOG="$DIR/log"
GOOD="$DIR/good.tar.gz"
GOOD_SUM="$DIR/good.md5"
STATUS="$RUN/hutor-watchdog.status"
FORCE="$RUN/hutor-watchdog.force_offline"
HEARTBEAT="$RUN/hutor-pi-heartbeat"
GPIO=/sys/class/gpio/modem1power/value
# Floors that no config can lower (only a sandbox run with HW_UCI_DIR skips them): the modem needs about a minute to
# connect after a boot, so an early reboot threshold turns into an endless reboot loop (happened in a live test).
MIN_REBOOT_AFTER=600
BOOT_GRACE=180
if [ -n "$HW_UCI_DIR" ]; then
	MIN_REBOOT_AFTER=0
	BOOT_GRACE=0
fi
CONFIG_FILES="etc/config/network etc/config/firewall etc/config/dhcp etc/config/system etc/config/wireless etc/config/kroks-dev-modem etc/config/kroks-net-check etc/config/dropbear"

cfg() { # option default
	v=$(uci ${HW_UCI_DIR:+-c "$HW_UCI_DIR"} -q get "hutor-watchdog.main.$1")
	echo "${v:-$2}"
}

load_config() {
	ENABLED=$(cfg enabled 1)
	DRY_RUN=${HW_DRY_RUN:-$(cfg dry_run 1)}
	INTERVAL=$(cfg interval 60)
	T_IFUP=$(cfg t_ifup 600)
	T_SERVICES=$(cfg t_services 900)
	T_MODEM=$(cfg t_modem 1320)
	T_SIMINJ=$(cfg t_siminj 1680)
	REBOOT_AFTER=$(cfg reboot_after "2100 3600 7200 14400 21600")
	STABLE_RESET=$(cfg stable_reset 600)
	GOOD_AFTER=$(cfg good_after 21600)
	RESTORE_ENABLED=$(cfg restore_enabled 1)
	RESTORE_AFTER_REBOOTS=$(cfg restore_after_reboots 2)
	FACTORY_ENABLED=$(cfg factory_enabled 0)
	FACTORY_AFTER_REBOOTS=$(cfg factory_after_reboots 5)
	PING_TARGETS=$(cfg ping_targets "1.1.1.1 8.8.8.8 77.88.8.8")
	HTTP_TARGETS=$(cfg http_targets "http://connectivitycheck.gstatic.com/generate_204 http://ya.ru")
}

log() {
	logger -t hutor-watchdog "$*"
	[ -f "$LOG" ] && [ "$(wc -c <"$LOG")" -gt 24000 ] && mv "$LOG" "$LOG.1"
	echo "$(date '+%Y-%m-%d %H:%M:%S') $*" >>"$LOG"
}

now_up() { cut -d. -f1 /proc/uptime; }

load_state() {
	REBOOTS=0
	LAST_RESTORE=0
	LAST_FACTORY=0
	[ -f "$STATE" ] && . "$STATE"
}

save_state() {
	printf 'REBOOTS=%s\nLAST_RESTORE=%s\nLAST_FACTORY=%s\n' "$REBOOTS" "$LAST_RESTORE" "$LAST_FACTORY" >"$STATE.new" &&
		mv "$STATE.new" "$STATE"
	sync
}

# Online if any ping or any HTTP request succeeds.
online() {
	[ -f "$FORCE" ] && return 1
	for h in $PING_TARGETS; do
		ping -c 1 -W 3 "$h" >/dev/null 2>&1 && return 0
	done
	for u in $HTTP_TARGETS; do
		uclient-fetch -q -T 8 -O /dev/null "$u" >/dev/null 2>&1 && return 0
	done
	return 1
}

config_sum() {
	(cd / && cat $CONFIG_FILES 2>/dev/null) | md5sum | cut -d' ' -f1
}

save_good() {
	sum=$(config_sum)
	[ -f "$GOOD" ] && [ "$(cat "$GOOD_SUM" 2>/dev/null)" = "$sum" ] && return
	files=""
	for f in $CONFIG_FILES; do [ -f "/$f" ] && files="$files $f"; done
	tar -C / -czf "$GOOD.new" $files && mv "$GOOD.new" "$GOOD" && echo "$sum" >"$GOOD_SUM" &&
		log "saved the current config as known-good ($sum)"
	sync
}

good_differs() {
	[ -f "$GOOD" ] && [ "$(cat "$GOOD_SUM" 2>/dev/null)" != "$(config_sum)" ]
}

# True when the Pi touched the heartbeat within 10 minutes and declared that it can re-provision this router.
pi_can_reprovision() {
	[ -f "$HEARTBEAT" ] || return 1
	grep -q '^armed$' "$HEARTBEAT" || return 1
	age=$(($(date +%s) - $(date -r "$HEARTBEAT" +%s)))
	[ "$age" -ge 0 ] && [ "$age" -lt 600 ]
}

older_than_a_day() { # epoch of the last run, 0 = never
	[ "$1" -eq 0 ] || [ $(($(date +%s) - $1)) -ge 86400 ]
}

act_ifup() {
	ifdown modem1
	sleep 10
	ifup modem1
}

act_services() {
	mmcli -m any -r >/dev/null 2>&1
	sleep 20
	/etc/init.d/modemmanager restart
	sleep 20
	/etc/init.d/kroks-dev-modem restart
	/etc/init.d/kroks-net-check restart
	sleep 10
	ifup modem1
}

act_modem_power() {
	[ -w "$GPIO" ] || {
		log "no modem power GPIO"
		return
	}
	trap 'echo 1 >"$GPIO"' INT TERM
	echo 0 >"$GPIO"
	sleep 15
	echo 1 >"$GPIO"
	trap - INT TERM
}

act_siminj() {
	for t in slave master; do
		log "siminj $t reboot: $(ubus -t 30 call kroks.dev.siminj reboot "{\"target\":\"$t\",\"boot\":false}" 2>&1 | tr -d '\n\t')"
		sleep 10
	done
}

step() { # description function
	if [ "$DRY_RUN" = 1 ]; then
		log "DRY-RUN, offline ${OFFLINE}s: would $1"
	else
		log "offline ${OFFLINE}s: $1"
		"$2"
	fi
}

reboot_stage() {
	if [ "$FACTORY_ENABLED" = 1 ] && [ "$REBOOTS" -ge "$FACTORY_AFTER_REBOOTS" ] &&
		older_than_a_day "$LAST_FACTORY" && pi_can_reprovision; then
		what=factory
	elif [ "$RESTORE_ENABLED" = 1 ] && [ "$REBOOTS" -ge "$RESTORE_AFTER_REBOOTS" ] &&
		older_than_a_day "$LAST_RESTORE" && good_differs; then
		what=restore
	else
		what=reboot
	fi

	if [ "$DRY_RUN" = 1 ]; then
		log "DRY-RUN, offline ${OFFLINE}s: would $what (reboot number $((REBOOTS + 1)))"
		# Simulate the reboot and the once-a-day limits so that the rest of the ladder can be observed.
		REBOOTS=$((REBOOTS + 1))
		[ "$what" = factory ] && LAST_FACTORY=$(date +%s)
		[ "$what" = restore ] && LAST_RESTORE=$(date +%s)
		reset_ladder
		return
	fi

	log "offline ${OFFLINE}s: $what (reboot number $((REBOOTS + 1)))"
	REBOOTS=$((REBOOTS + 1))
	case $what in
	factory)
		LAST_FACTORY=$(date +%s)
		save_state
		jffs2reset -y && reboot
		;;
	restore)
		LAST_RESTORE=$(date +%s)
		save_state
		tar -C / -xzf "$GOOD"
		sync
		reboot
		;;
	*)
		save_state
		reboot
		;;
	esac
	sleep 120
}

reset_ladder() {
	OFFLINE_SINCE=""
	DONE_IFUP=""
	DONE_SERVICES=""
	DONE_MODEM=""
	DONE_SIMINJ=""
}

check_once() {
	if online; then
		[ -n "$OFFLINE_SINCE" ] && log "online again after $(($(now_up) - OFFLINE_SINCE))s"
		reset_ladder
		now=$(now_up)
		ONLINE_SINCE=${ONLINE_SINCE:-$now}
		if [ $((now - ONLINE_SINCE)) -ge "$STABLE_RESET" ] && [ "$REBOOTS" -gt 0 ]; then
			REBOOTS=0
			[ "$DRY_RUN" = 1 ] || save_state
		fi
		[ $((now - ONLINE_SINCE)) -ge "$GOOD_AFTER" ] && save_good
		echo "state=online dry_run=$DRY_RUN reboots=$REBOOTS" >"$STATUS"
		return
	fi

	ONLINE_SINCE=""
	now=$(now_up)
	if [ "$now" -lt "$BOOT_GRACE" ]; then
		echo "state=booting dry_run=$DRY_RUN reboots=$REBOOTS" >"$STATUS"
		return
	fi
	[ -z "$OFFLINE_SINCE" ] && OFFLINE_SINCE=$now && log "internet check failed"
	OFFLINE=$((now - OFFLINE_SINCE))
	echo "state=offline seconds=$OFFLINE dry_run=$DRY_RUN reboots=$REBOOTS" >"$STATUS"

	limit=""
	i=0
	for l in $REBOOT_AFTER; do
		limit=$l
		[ "$i" -ge "$REBOOTS" ] && break
		i=$((i + 1))
	done
	[ "${limit:-0}" -lt "$MIN_REBOOT_AFTER" ] && limit=$MIN_REBOOT_AFTER

	if [ "$OFFLINE" -ge "$limit" ]; then
		reboot_stage
	elif [ "$OFFLINE" -ge "$T_SIMINJ" ] && [ -z "$DONE_SIMINJ" ]; then
		DONE_SIMINJ=1
		step "reboot the SIM injector" act_siminj
	elif [ "$OFFLINE" -ge "$T_MODEM" ] && [ -z "$DONE_MODEM" ]; then
		DONE_MODEM=1
		step "power-cycle the modem" act_modem_power
	elif [ "$OFFLINE" -ge "$T_SERVICES" ] && [ -z "$DONE_SERVICES" ]; then
		DONE_SERVICES=1
		step "reset the modem and restart modem services" act_services
	elif [ "$OFFLINE" -ge "$T_IFUP" ] && [ -z "$DONE_IFUP" ]; then
		DONE_IFUP=1
		step "restart the mobile interface" act_ifup
	fi
}

mkdir -p "$DIR"
load_config
load_state
reset_ladder
ONLINE_SINCE=""
log "started (dry_run=$DRY_RUN factory_enabled=$FACTORY_ENABLED reboots=$REBOOTS)"

while true; do
	load_config
	[ "$ENABLED" = 1 ] && check_once
	sleep "$INTERVAL"
done
