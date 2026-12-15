# upstream-version: matterjs-server 1.6.1
# upstream-version: hass-otbr-docker 0.5.0
# The two lines above are read by the Home Assistant automation 'Addon upstream watch' (release check).
# Keep them in step with the pinned digests below. matterjs-server 1.6.1 is verified (digest = tag 1.6.1);
# the OTBR digest is a build of hass-otbr-docker commit d8945fd, release v0.5.0 is the baseline (not verified to be identical).
# Both images are Debian trixie; pinned by digest.
FROM ghcr.io/matter-js/matterjs-server@sha256:5591f9f65926ca4b13b34cfd9c9888cb9d9ee9f147fe0b04c8e025cbeeee0eb7 AS matter

FROM matter AS deps
USER root
WORKDIR /opt/addon
RUN npm install --no-audit --no-fund mqtt@5

FROM ghcr.io/ownbee/hass-otbr-docker@sha256:70bdba58d5194bebbb66fdb8700e664009f50bd5cd887dec70f9640fafee3797
COPY --from=matter /usr/local/bin/node /usr/local/bin/node
COPY --from=matter /app /app
COPY --from=deps /opt/addon/node_modules /opt/addon/node_modules
COPY rootfs /
COPY app /opt/addon

ENV DEVICE=/tmp/ttyOTBR BAUDRATE=460800 FLOW_CONTROL=0 FIREWALL=0 NAT64=0 BACKBONE_IF=eth0 OTBR_LOG_LEVEL=notice

RUN find /etc/s6-overlay /opt/addon -maxdepth 4 -type f -not -path '*/node_modules/*' -exec sed -i 's/\r$//' {} + \
 && chmod 0755 /opt/addon/start.sh /etc/s6-overlay/s6-rc.d/matter-server/run /etc/s6-overlay/s6-rc.d/hutor-bridge/run

ENTRYPOINT ["/opt/addon/start.sh"]
