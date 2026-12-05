# Pinned to the Zigbee2MQTT version of the Hutor backup (stock add-on 45df7312_zigbee2mqtt 2.14.4-1).
FROM koenkk/zigbee2mqtt:2.14.4

RUN apk add --no-cache python3 py3-yaml

ARG BUILD_VERSION=dev
ENV ADDON_VERSION=${BUILD_VERSION}

COPY prestart.py run.sh /opt/addon/
RUN sed -i 's/\r$//' /opt/addon/run.sh /opt/addon/prestart.py && chmod 0755 /opt/addon/run.sh

ENTRYPOINT ["/opt/addon/run.sh"]
CMD []
