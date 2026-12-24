# Pipeline graph (/pipeline/): the page (Node) and its read-only backend (Go). Both are built here, nothing built is committed.
FROM node:26.15.0-trixie-slim AS ui
WORKDIR /ui
COPY ui/package.json ui/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY ui/ ./
RUN npm run build

FROM golang:1.27.5-trixie AS backend
WORKDIR /src
COPY backend/go.mod backend/go.sum ./
RUN go mod download
COPY backend/ ./
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /alloy-graph .

FROM debian:12.15-slim

# libsystemd0: Alloy reads the host journal through it. nginx: Ingress front of the Alloy debug UI (nginx.conf). The Alloy release is pinned and checked against the official SHA256SUMS.
ARG ALLOY_VERSION=v1.23.0
ARG BUILD_ARCH
RUN set -eux; \
    apt-get update; \
    apt-get install -y --no-install-recommends ca-certificates curl jq unzip libsystemd0 nginx; \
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

COPY --from=ui /ui/dist /usr/share/alloy-graph
COPY --from=backend /alloy-graph /usr/local/bin/alloy-graph
COPY run.sh /run.sh
COPY nginx.conf /etc/nginx/nginx.conf
RUN chmod a+x /run.sh

CMD ["/run.sh"]
