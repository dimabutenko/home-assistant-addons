FROM crocodilestick/calibre-web-automated:v4.0.8

# Home Assistant ingress: a small nginx (port 8099) that turns X-Ingress-Path into X-Script-Name.
RUN apt-get update \
    && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends nginx-light \
    && rm -rf /var/lib/apt/lists/*
COPY rootfs/ /
RUN sed -i 's/\r$//' /etc/nginx/ha-ingress.conf /etc/s6-overlay/s6-rc.d/svc-ha-ingress/run /etc/s6-overlay/s6-rc.d/svc-ha-ingress/type \
    && chmod 0755 /etc/s6-overlay/s6-rc.d/svc-ha-ingress/run

COPY 01-ha-links.sh /etc/cont-init.d/01-ha-links
RUN chmod a+x /etc/cont-init.d/01-ha-links