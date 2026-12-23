#!/usr/bin/with-contenv bashio
# shellcheck shell=bash
# RDP Client add-on: starts X on the host's HDMI output and keeps Remmina running full screen.
# The X start-up (tty0 hack, udev tagging, card selection) follows the HAOSKiosk add-on (puterboy/HAOS-kiosk).

KEYBOARD_LAYOUT=$(bashio::config 'keyboard_layout' 'us')
KEYBOARD_OPTIONS=$(bashio::config 'keyboard_options' '')
OUTPUT_NUMBER=$(bashio::config 'output_number' '1')
ROTATE_DISPLAY=$(bashio::config 'rotate_display' 'normal')
SCREEN_TIMEOUT=$(bashio::config 'screen_timeout' '0')

bashio::log.info "RDP Client starting (layout=${KEYBOARD_LAYOUT}, output=${OUTPUT_NUMBER}, rotate=${ROTATE_DISPLAY})"

TTY0_DELETED=""
cleanup() {
    local code=$?
    bashio::log.info "Stopping..."
    jobs -p | xargs -r kill 2>/dev/null
    [ -n "$TTY0_DELETED" ] && [ ! -e /dev/tty0 ] && mknod -m 620 /dev/tty0 c 4 0
    exit "$code"
}
trap cleanup EXIT
# A stop (SIGTERM) must end with exit code 0, else the Supervisor shows the app in state "error".
trap 'exit 0' HUP INT QUIT TERM

# Persistent home: Remmina keeps its profiles (~/.local/share/remmina) and settings (~/.config/remmina) here
export HOME=/data/home
mkdir -p "$HOME/.config/openbox" "$HOME/.local/share/remmina" "$HOME/.config/remmina"

#### X refuses to start while /dev/tty0 exists in the container: remove it for the start-up, restore it afterwards
if [ -e /dev/tty0 ]; then
    if mount -o remount,rw /dev && rm -f /dev/tty0; then
        TTY0_DELETED=1
    else
        bashio::log.error "Could not remove /dev/tty0, X will probably fail to start"
    fi
fi

#### udev: X/libinput find keyboards and mice through the udev database
udevd --daemon || bashio::log.warning "udevd did not start, input devices may not work"
udevadm trigger
udevadm settle --timeout=10
for dev in /dev/input/event*; do
    [ -c "$dev" ] || continue
    devpath=$(udevadm info --query=path --name="$dev" 2>/dev/null) || continue
    udevadm test "$devpath" >/dev/null 2>&1   # replays the rules so the device gets its ID_INPUT_* tags
done
udevadm settle --timeout=10

#### Pick the DRM card that has a connected output (on a Pi 5 that is the vc4 card, not the v3d render card)
selected_card=""
for status_path in /sys/class/drm/card[0-9]*-*/status; do
    [ -e "$status_path" ] || continue
    port=$(basename "$(dirname "$status_path")")
    bashio::log.info "DRM output ${port}: $(cat "$status_path")"
    if [ -z "$selected_card" ] && [ "$(cat "$status_path")" = "connected" ]; then
        selected_card=${port%%-*}
    fi
done
if [ -z "$selected_card" ]; then
    bashio::log.fatal "No connected monitor found. Plug the monitor in (a host reboot may be needed) and restart the add-on."
    exit 1
fi
bashio::log.info "Using /dev/dri/${selected_card}"
cp /etc/X11/xorg.conf.default /etc/X11/xorg.conf
sed -i "/Option[[:space:]]*\"DRI\"/a\    Option      \"kmsdev\" \"/dev/dri/${selected_card}\"" /etc/X11/xorg.conf

#### Start X
Xorg -nolisten tcp </dev/null 2>&1 | grep -v "Could not resolve keysym\|Errors from xkbcomp\|XKEYBOARD keymap compiler" &
for i in $(seq 1 30); do
    xset q >/dev/null 2>&1 && break
    sleep 1
done
if [ -n "$TTY0_DELETED" ]; then
    mknod -m 620 /dev/tty0 c 4 0 && TTY0_DELETED=""
fi
if ! xset q >/dev/null 2>&1; then
    bashio::log.fatal "X did not start within 30 s"
    exit 1
fi
bashio::log.info "X started after ${i} s"
xinput list --name-only 2>/dev/null | sed 's/^/  input: /'

#### Output: use the N-th connected output, switch the others off
mapfile -t OUTPUTS < <(xrandr --query | awk '/ connected/ {print $1}')
if [ "${#OUTPUTS[@]}" -eq 0 ]; then
    bashio::log.fatal "xrandr sees no connected output"
    exit 1
fi
[ "$OUTPUT_NUMBER" -gt "${#OUTPUTS[@]}" ] && OUTPUT_NUMBER=${#OUTPUTS[@]}
OUTPUT_NAME=${OUTPUTS[$((OUTPUT_NUMBER - 1))]}
for out in "${OUTPUTS[@]}"; do
    if [ "$out" = "$OUTPUT_NAME" ]; then
        xrandr --output "$out" --primary --auto --rotate "$ROTATE_DISPLAY"
    else
        xrandr --output "$out" --off
    fi
done
bashio::log.info "Output ${OUTPUT_NAME}: $(xrandr --query --current | awk -v o="$OUTPUT_NAME" '$1==o {print $3}')"

#### Screen blanking (0 = never)
if [ "$SCREEN_TIMEOUT" -gt 0 ]; then
    xset s "$SCREEN_TIMEOUT" "$SCREEN_TIMEOUT"
    xset +dpms
    xset dpms "$SCREEN_TIMEOUT" "$SCREEN_TIMEOUT" "$SCREEN_TIMEOUT"
else
    xset s off
    xset -dpms
fi

#### Keyboard layout of the local UI (inside the RDP session Windows uses its own layout)
if [ -n "$KEYBOARD_OPTIONS" ]; then
    setxkbmap -layout "$KEYBOARD_LAYOUT" -option "" -option "$KEYBOARD_OPTIONS"
else
    setxkbmap -layout "$KEYBOARD_LAYOUT"
fi

#### Openbox: stock config plus a rule that maximizes every window without borders
RC="$HOME/.config/openbox/rc.xml"
cp /etc/xdg/openbox/rc.xml "$RC"
sed -i 's|<number>[0-9]*</number>|<number>1</number>|' "$RC"
APPS=/etc/rdp_client/openbox-apps.xml
if grep -q '</applications>' "$RC"; then
    awk -v f="$APPS" '/<\/applications>/ {while ((getline l < f) > 0) print l; close(f)} {print}' "$RC" > "$RC.new"
else
    awk -v f="$APPS" '/<\/openbox_config>/ {print "<applications>"; while ((getline l < f) > 0) print l; close(f); print "</applications>"} {print}' "$RC" > "$RC.new"
fi
mv "$RC.new" "$RC"
openbox --config-file "$RC" &
sleep 1

#### Remmina: restart it whenever it is closed, so the monitor never stays empty
bashio::log.info "Starting Remmina"
while true; do
    # In the background + wait: bash runs a trap only after a foreground command ends, so a stop would wait for Remmina.
    dbus-run-session -- remmina &
    wait $!
    bashio::log.info "Remmina exited (code $?), restarting in 2 s"
    sleep 2
done
