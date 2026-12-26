FROM golang:1.26-alpine AS rtsp
WORKDIR /src
COPY rtsp/go.mod rtsp/go.sum ./
RUN go mod download
COPY rtsp ./
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /avent-rtsp .

FROM alpine:3.25
# cryptography and aiohttp come from Alpine (prebuilt); aiohttp serves the sign-in page and calls the cloud
# ffmpeg draws the alert frames (/camera_alert)
RUN apk add --no-cache python3 py3-pip py3-cryptography py3-aiohttp ffmpeg
COPY requirements.txt /tmp/requirements.txt
RUN pip install --no-cache-dir --break-system-packages -r /tmp/requirements.txt
COPY --from=rtsp /avent-rtsp /usr/local/bin/avent-rtsp
COPY app /app
CMD ["python3", "-u", "/app/main.py"]
