#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${BASE_URL:-http://localhost:8080}"
VIDEO="${1:?uso: smoke-test.sh <arquivo-de-video>}"
EMAIL="smoke-$(date +%s)-$RANDOM@fiapx.local"
PASSWORD="senha123"

wait_for() {
  for _ in $(seq 1 60); do
    if curl -fs "$1" >/dev/null 2>&1; then return 0; fi
    sleep 2
  done
  echo "timeout esperando $1" >&2
  return 1
}

wait_for "$BASE_URL/nginx-health"

echo "1. cadastro de $EMAIL"
for _ in $(seq 1 30); do
  CODE=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE_URL/api/auth/register" \
    -H 'Content-Type: application/json' \
    -d "{\"name\":\"Smoke Test\",\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\"}")
  [ "$CODE" = "201" ] && break
  sleep 2
done
[ "$CODE" = "201" ] || { echo "cadastro falhou: HTTP $CODE"; exit 1; }

echo "2. login"
TOKEN=$(curl -fs -X POST "$BASE_URL/api/auth/login" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\"}" | jq -r .accessToken)
[ -n "$TOKEN" ] && [ "$TOKEN" != "null" ]

echo "3. rota protegida sem token deve dar 401"
CODE=$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/api/videos")
[ "$CODE" = "401" ] || { echo "esperado 401, veio $CODE"; exit 1; }

echo "4. upload"
VIDEO_ID=""
for _ in $(seq 1 30); do
  RESP=$(curl -s -w '\n%{http_code}' -X POST "$BASE_URL/api/videos" -H "Authorization: Bearer $TOKEN" -F "videos=@$VIDEO")
  CODE=$(echo "$RESP" | tail -n1)
  if [ "$CODE" = "202" ]; then VIDEO_ID=$(echo "$RESP" | sed '$d' | jq -r '.videos[0].id'); break; fi
  sleep 2
done
[ -n "$VIDEO_ID" ] || { echo "upload falhou: $RESP"; exit 1; }
echo "   video $VIDEO_ID aceito (202)"

echo "5. aguardando processamento"
STATUS=""
for _ in $(seq 1 90); do
  STATUS=$(curl -fs "$BASE_URL/api/videos/$VIDEO_ID" -H "Authorization: Bearer $TOKEN" | jq -r .status)
  echo "   status: $STATUS"
  [ "$STATUS" = "DONE" ] || [ "$STATUS" = "FAILED" ] && break
  sleep 2
done
[ "$STATUS" = "DONE" ] || { echo "processamento terminou em $STATUS"; exit 1; }

echo "6. download do zip"
curl -fs -o /tmp/fiapx-smoke.zip "$BASE_URL/api/videos/$VIDEO_ID/download" -H "Authorization: Bearer $TOKEN"
FRAMES=$(unzip -l /tmp/fiapx-smoke.zip | grep -c '\.png$')
echo "   zip com $FRAMES frames"
[ "$FRAMES" -gt 0 ]

echo "7. listagem do usuário"
curl -fs "$BASE_URL/api/videos" -H "Authorization: Bearer $TOKEN" | jq -e '.videos | length >= 1' >/dev/null

echo "SMOKE TEST OK"
