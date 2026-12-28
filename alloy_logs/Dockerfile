# Pipeline graph (/pipeline/): the page (Node) and its read-only backend (Go). Both are built here, nothing built is committed.
FROM node:26.15.0-trixie-slim AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web/ ./
# HA builds the image on the host, which is short of memory: one build worker takes the peak from 1.2 to 0.8 GB.
ENV NG_BUILD_MAX_WORKERS=1 NG_BUILD_PARALLEL_TS=0
RUN npm run build

FROM golang:1.27.5-trixie AS backend
WORKDIR /src
COPY backend/go.mod backend/go.sum ./
RUN go mod download
COPY backend/ ./
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /alloy-graph .

FROM debian:12.15-slim

# libsystemd0: Alloy reads the host journal through it. nginx: Ingress front of the pipeline page and of the Alloy API it reads (nginx.conf). Alloy is the patched build of this repository (alloy-patches/, release alloy-<version>-patch<level>), pinned by its sha256.
ARG ALLOY_VERSION=v1.23.0
ARG ALLOY_PATCH_LEVEL=5
ARG ALLOY_SHA256=893ab3ab353e14fc73e0d43eb2c109d48f4621bbf3e318492c21f72abab190cb
ARG BUILD_ARCH
RUN set -eux; \
    apt-get update; \
    apt-get install -y --no-install-recommends ca-certificates curl jq libsystemd0 nginx; \
    [ "${BUILD_ARCH:-aarch64}" = aarch64 ] || { echo "unsupported arch: ${BUILD_ARCH}"; exit 1; }; \
    cd /tmp; \
    curl -fsSLO "https://github.com/dimabutenko/home-assistant-addons/releases/download/alloy-${ALLOY_VERSION}-patch${ALLOY_PATCH_LEVEL}/alloy-linux-arm64"; \
    echo "${ALLOY_SHA256}  alloy-linux-arm64" | sha256sum -c -; \
    install -m 0755 alloy-linux-arm64 /usr/local/bin/alloy; \
    rm -rf /tmp/* /var/lib/apt/lists/*

COPY --from=web /web/dist /usr/share/alloy-graph
COPY --from=backend /alloy-graph /usr/local/bin/alloy-graph
COPY run.sh /run.sh
COPY nginx.conf /etc/nginx/nginx.conf
RUN chmod a+x /run.sh

CMD ["/run.sh"]
