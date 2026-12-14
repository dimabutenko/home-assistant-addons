# Upstream DzenAnalytics built from source so that it can run behind Home Assistant ingress.
ARG UPSTREAM_VERSION=1.43.2

# The output is static files, so build on the runner's own platform (no emulation).
FROM --platform=$BUILDPLATFORM node:26-alpine AS build
ARG UPSTREAM_VERSION
WORKDIR /app
ADD https://github.com/DEADover/DzenAnalytics/archive/refs/tags/v${UPSTREAM_VERSION}.tar.gz /tmp/src.tar.gz
RUN tar -xzf /tmp/src.tar.gz --strip-components=1 -C /app && npm ci
# The ingress path is known only at run time: build with a placeholder, nginx replaces it.
RUN APP_BASE=/__INGRESS__/ npm run build && grep -q /__INGRESS__/ dist/index.html

FROM nginx:1.31-alpine
COPY --from=build /app/dist/ /var/www/html/
COPY nginx.conf /etc/nginx/conf.d/default.conf
RUN nginx -t
EXPOSE 8000 8099
