#!/bin/sh
set -e
until mc alias set local "http://${MINIO_HOST:-minio}:9000" "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" >/dev/null 2>&1; do
  echo "aguardando minio..."
  sleep 2
done
mc mb --ignore-existing local/fiapx-videos
mc mb --ignore-existing local/fiapx-zips
mc ilm rule add --expire-days 7 local/fiapx-videos >/dev/null 2>&1 || true
echo "buckets prontos"
