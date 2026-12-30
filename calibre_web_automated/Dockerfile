FROM crocodilestick/calibre-web-automated:v5.0.0

# Settings and databases stay in the upstream /config, where the add-on config folder is mounted.
# CWA_BIND keeps the app reachable only through nginx: it trusts the login header from any client.
ENV CWA_LIBRARY_DIR=/media/calibre-automated/library \
    CWA_INGEST_DIR=/media/calibre-automated/ingest \
    CWA_BIND=127.0.0.1:8083

# Home Assistant ingress: a small nginx (port 8099) that turns X-Ingress-Path into X-Script-Name.
RUN apt-get update \
    && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends nginx-light \
    && rm -rf /var/lib/apt/lists/*
COPY rootfs/ /
RUN sed -i 's/\r$//' /etc/nginx/ha-ingress.conf /usr/local/bin/ha-entrypoint \
    && chmod 0755 /usr/local/bin/ha-entrypoint

# A first start may rewrite the ownership of a large library before the app answers.
# 8085 is the direct port of nginx: any HTTP answer means nginx is alive.
HEALTHCHECK --interval=30s --timeout=5s --start-period=600s --retries=3 \
    CMD curl -fs -o /dev/null --max-time 2 http://127.0.0.1:8083/health/live && curl -s -o /dev/null --max-time 2 http://127.0.0.1:8085/

ENTRYPOINT ["/usr/local/bin/ha-entrypoint"]
