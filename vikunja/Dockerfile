# Spike Dockerfile (task 01). NOT built: Docker is unavailable on the dev PC.
# Pieces were built natively (see HANDOFF.md). Digests to be pinned in task 03/04.
ARG VIKUNJA_VERSION=v2.9.1

FROM node:26.15.0-alpine AS frontend
ARG VIKUNJA_VERSION
RUN apk add --no-cache git && npm install -g pnpm@12.29.0
WORKDIR /src
RUN git clone --depth 1 --branch ${VIKUNJA_VERSION} https://github.com/go-vikunja/vikunja.git .
WORKDIR /src/frontend
ENV PUPPETEER_SKIP_DOWNLOAD=true CYPRESS_INSTALL_BINARY=0 \
    VIKUNJA_FRONTEND_BASE=/__VIKUNJA_BASE__/
RUN pnpm install --frozen-lockfile \
 && echo "{\"VERSION\": \"${VIKUNJA_VERSION}\"}" > src/version.json \
 && pnpm run build

FROM golang:1.27-alpine AS api
ARG VIKUNJA_VERSION
RUN apk add --no-cache gcc musl-dev
WORKDIR /src
COPY --from=frontend /src/ ./
ENV CGO_ENABLED=1
RUN go build -ldflags "-s -w -X code.vikunja.io/api/pkg/version.Version=${VIKUNJA_VERSION}" -o /vikunja .

FROM alpine:3.22
RUN apk add --no-cache nginx ca-certificates tzdata
COPY --from=api /vikunja /app/vikunja/vikunja
COPY nginx.conf /etc/nginx/nginx.conf
COPY run.sh /run.sh
COPY autologin.js /app/autologin.js
RUN chmod +x /run.sh
CMD ["/run.sh"]
