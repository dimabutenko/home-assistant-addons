#!/bin/bash
set -e

echo "INFO: [HA Addon] Setting up storage mounts (01-ha-links)..."

CONFIG_DIR="/config"
INGEST_DIR="/cwa-book-ingest"
LIBRARY_DIR="/calibre-library"

DATA_SOURCE_CONFIG="/media/calibre-automated/config"
DATA_SOURCE_INGEST="/media/calibre-automated/ingest"
DATA_SOURCE_LIBRARY="/media/calibre-automated/library"

mkdir -p ${DATA_SOURCE_CONFIG}
mkdir -p ${DATA_SOURCE_INGEST}
mkdir -p ${DATA_SOURCE_LIBRARY}

echo "INFO: [HA Addon] Mounting volumes..."
mount --bind ${DATA_SOURCE_CONFIG} ${CONFIG_DIR}
mount --bind ${DATA_SOURCE_INGEST} ${INGEST_DIR}
mount --bind ${DATA_SOURCE_LIBRARY} ${LIBRARY_DIR}

echo "INFO: [HA Addon] Storage is mounted. Handing over to s6-overlay init..."