FROM alpine:3.25

# BUILD_VERSION is passed by the Supervisor (version from config.yaml)
ARG BUILD_VERSION
ENV ADDON_VERSION=${BUILD_VERSION}

# Packages are installed into a venv so that the pinned versions do not clash with the Alpine system packages
RUN apk add --no-cache python3 py3-pip
COPY requirements.txt /tmp/requirements.txt
RUN python3 -m venv /opt/venv && /opt/venv/bin/pip install --no-cache-dir -r /tmp/requirements.txt && rm /tmp/requirements.txt

WORKDIR /app
COPY mail_audit /app/mail_audit

CMD ["/opt/venv/bin/python", "-u", "-m", "mail_audit"]
