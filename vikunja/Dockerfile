# First build runs in CI (.github/workflows/build-vikunja.yml); Docker is unavailable on the dev PC. Pieces were built natively (see HANDOFF.md).
# Base image digests (multi-arch index) looked up on 2026-12-22 from the Docker Hub registry API.
ARG VIKUNJA_VERSION=v2.9.1

FROM node:26.15.0-alpine@sha256:df75aada7d777a1df91caffb68473c444bd6c9704280d878e6d66b4f638a58d3 AS frontend
ARG VIKUNJA_VERSION
RUN apk add --no-cache git && npm install -g pnpm@12.29.0
WORKDIR /src
RUN git clone --depth 1 --branch ${VIKUNJA_VERSION} https://github.com/go-vikunja/vikunja.git .
WORKDIR /src/frontend
ENV PUPPETEER_SKIP_DOWNLOAD=true CYPRESS_INSTALL_BINARY=0 \
    VIKUNJA_FRONTEND_BASE=/__VIKUNJA_BASE__/
RUN pnpm install --frozen-lockfile \
 && echo "{\"VERSION\": \"${VIKUNJA_VERSION}\"}" > src/version.json \
 && pnpm run build \
 && rm -rf node_modules

FROM golang:1.27-alpine@sha256:8a75a689dd0c842764e6df05ff6d8a06fd2c2824f3668352f747bef28e6b39fa AS api
ARG VIKUNJA_VERSION
RUN apk add --no-cache gcc musl-dev
WORKDIR /src
COPY --from=frontend /src/ ./
ENV CGO_ENABLED=1
RUN go build -ldflags "-s -w -X code.vikunja.io/api/pkg/version.Version=${VIKUNJA_VERSION}" -o /vikunja .

FROM alpine:3.22@sha256:49340b346798875b5592e5d420241f2f9cfba5f47e62ebb1446a1b34734e898f
RUN apk add --no-cache nginx python3 ca-certificates tzdata
COPY --from=api /vikunja /app/vikunja/vikunja
COPY nginx.conf /etc/nginx/nginx.conf
COPY run.sh /run.sh
COPY autologin.js /app/autologin.js
COPY ha_users.py /app/ha_users.py
RUN chmod +x /run.sh
CMD ["/run.sh"]
