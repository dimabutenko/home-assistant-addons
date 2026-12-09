FROM alpine:3.20

RUN apk add --no-cache nvme-cli jq curl python3

COPY run.sh collector.py /
RUN chmod a+x /run.sh

CMD ["/run.sh"]
