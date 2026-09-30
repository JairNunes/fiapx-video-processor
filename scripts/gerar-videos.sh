#!/usr/bin/env bash
set -euo pipefail
DIR="${1:-samples}"
N="${2:-5}"
mkdir -p "$DIR"
for i in $(seq 1 "$N"); do
  ffmpeg -loglevel error -y -f lavfi -i "testsrc=duration=$((10 + i * 2)):size=640x360:rate=24" \
    -f lavfi -i "sine=frequency=$((300 + i * 100)):duration=$((10 + i * 2))" \
    -pix_fmt yuv420p -shortest "$DIR/video-$i.mp4"
done
printf 'nao sou um video' > "$DIR/corrompido.mp4"
ls -lh "$DIR"
