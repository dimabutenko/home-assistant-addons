FROM debian:12.15-slim

# libsystemd0: Alloy reads the host journal through it. The Alloy release is pinned and checked against the official SHA256SUMS.
ARG ALLOY_VERSION=v1.23.0
ARG BUILD_ARCH
RUN set -eux; \
    apt-get update; \
    apt-get install -y --no-install-recommends ca-certificates curl jq unzip libsystemd0; \
    case "${BUILD_ARCH:-aarch64}" in \
        amd64)   A=linux-amd64 ;; \
        aarch64) A=linux-arm64 ;; \
        *) echo "unsupported arch: ${BUILD_ARCH}"; exit 1 ;; \
    esac; \
    cd /tmp; \
    curl -fsSLO "https://github.com/grafana/alloy/releases/download/${ALLOY_VERSION}/alloy-${A}.zip"; \
    curl -fsSLO "https://github.com/grafana/alloy/releases/download/${ALLOY_VERSION}/SHA256SUMS"; \
    grep " alloy-${A}.zip\$" SHA256SUMS | sha256sum -c -; \
    unzip alloy-${A}.zip; \
    install -m 0755 alloy-${A} /usr/local/bin/alloy; \
    rm -rf /tmp/* /var/lib/apt/lists/*

COPY run.sh /run.sh
RUN chmod a+x /run.sh

CMD ["/run.sh"]
