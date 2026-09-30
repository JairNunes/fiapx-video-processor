#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${BASE_URL:-http://localhost:8080}"
N="${N:-8}"
cd "$(dirname "$0")/.."

[ -f samples/video-1.mp4 ] || ./scripts/gerar-videos.sh samples "$N"

EMAIL="demo-$(date +%s)@fiapx.local"
curl -fs -X POST "$BASE_URL/api/auth/register" -H 'Content-Type: application/json' \
  -d "{\"name\":\"Demo FIAP X\",\"email\":\"$EMAIL\",\"password\":\"senha123\"}" >/dev/null
TOKEN=$(curl -fs -X POST "$BASE_URL/api/auth/login" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"senha123\"}" | jq -r .accessToken)
echo "usuário $EMAIL logado"

echo "enviando ${N} vídeos em paralelo + 1 arquivo corrompido..."
for f in samples/video-*.mp4 samples/corrompido.mp4; do
  curl -s -o /dev/null -w "  $(basename "$f") -> HTTP %{http_code}\n" -X POST "$BASE_URL/api/videos" \
    -H "Authorization: Bearer $TOKEN" -F "videos=@$f" &
done
wait

echo "acompanhando status (Ctrl+C pra sair)..."
while true; do
  LIST=$(curl -fs "$BASE_URL/api/videos" -H "Authorization: Bearer $TOKEN")
  clear
  echo "FIAP X — vídeos de $EMAIL"
  echo "$LIST" | jq -r '.videos[] | "\(.status)\t\(.frameCount // "-")\t\(.originalName)"' | column -t
  PEND=$(echo "$LIST" | jq '[.videos[] | select(.status=="PENDING" or .status=="PROCESSING")] | length')
  [ "$PEND" = "0" ] && break
  sleep 2
done
echo
echo "tudo processado. falhas geram e-mail em http://localhost:8025"
