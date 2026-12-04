FROM python:3.13-alpine3.22
RUN apk add --no-cache openssh-client openssh-keygen tzdata
COPY guard.py /app/guard.py
COPY kroks /app/kroks
CMD ["python3", "-u", "/app/guard.py"]
