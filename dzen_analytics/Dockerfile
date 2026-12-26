# Upstream DzenAnalytics built from source so that it can run behind Home Assistant ingress.
ARG UPSTREAM_VERSION=1.48.0

# The output is static files, so build on the runner's own platform (no emulation).
FROM --platform=$BUILDPLATFORM node:26-alpine AS build
ARG UPSTREAM_VERSION
WORKDIR /app
ADD https://github.com/DEADover/DzenAnalytics/archive/refs/tags/v${UPSTREAM_VERSION}.tar.gz /tmp/src.tar.gz
RUN tar -xzf /tmp/src.tar.gz --strip-components=1 -C /app && npm ci
# Keep the data on the add-on's disk (see ARCHITECTURE.md).
# apply.sh needs GNU patch and grep: BusyBox has no grep --include.
RUN apk add --no-cache patch grep
COPY web/ /web/
RUN sh /web/apply.sh /app
# The ingress path is known only at run time: build with a placeholder, nginx replaces it.
RUN APP_BASE=/__INGRESS__/ npm run build && grep -q /__INGRESS__/ dist/index.html

FROM nginx:1.31-alpine
RUN apk add --no-cache python3
COPY --from=build /app/dist/ /var/www/html/
COPY server/server.py /opt/server.py
COPY run.sh /run.sh
COPY nginx.conf /etc/nginx/conf.d/default.conf
RUN nginx -t
EXPOSE 8000 8099
CMD ["sh", "/run.sh"]
