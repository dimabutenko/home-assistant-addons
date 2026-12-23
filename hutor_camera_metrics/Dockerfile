FROM alpine:3.25

# BUILD_VERSION is passed by the Supervisor (version from config.yaml)
ARG BUILD_VERSION
ENV ADDON_VERSION=${BUILD_VERSION}

# numpy and Pillow come from Alpine packages (prebuilt, matched to the pinned Python of this alpine release)
RUN apk add --no-cache python3 py3-numpy py3-pillow py3-paramiko

WORKDIR /app
COPY camera_metrics /app/camera_metrics
COPY presets /app/presets

CMD ["python3", "-u", "-m", "camera_metrics"]
