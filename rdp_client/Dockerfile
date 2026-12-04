FROM ghcr.io/home-assistant/base:3.23

# X server, input, window manager and the RDP client (Remmina with its built-in FreeRDP plugin)
RUN apk add --no-cache \
        xorg-server \
        xf86-video-modesetting \
        xf86-input-libinput \
        mesa-dri-gallium \
        mesa-egl \
        mesa-gbm \
        libinput \
        libinput-udev \
        udev \
        xrandr \
        xset \
        xinput \
        setxkbmap \
        openbox \
        remmina \
        dbus \
        adwaita-icon-theme \
        font-dejavu \
        util-linux \
        bash

ENV DISPLAY=:0

COPY xorg.conf /etc/X11/xorg.conf.default
COPY openbox-apps.xml /etc/rdp_client/openbox-apps.xml
COPY run.sh /run.sh
RUN chmod a+x /run.sh

CMD ["/run.sh"]
