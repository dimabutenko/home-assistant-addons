# The front end is plain files: build them on the builder's own platform. Only the result goes into the image.
# Node 24 LTS satisfies the Angular CLI engines range (^22.22.3 || ^24.15.0 || >=26).
FROM --platform=$BUILDPLATFORM node:24.22.3-bookworm-slim AS web
WORKDIR /build/web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web/ ./
RUN npx ng build

FROM python:3.12-alpine

WORKDIR /opt/twinkly
COPY app/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY app/ /opt/twinkly/app/
COPY --from=web /build/app/web/ /opt/twinkly/app/web/

ENV PYTHONUNBUFFERED=1
EXPOSE 8099
CMD ["python", "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8099", "--no-access-log", "--timeout-graceful-shutdown", "2"]
