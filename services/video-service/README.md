# video-service

Recebe vídeos do usuário autenticado, guarda no MinIO, registra em `video_db.videos`, publica `video.uploaded` no RabbitMQ e acompanha o status do processamento consumindo a fila `video.status`. Contrato completo em `../../contracts/CONTRACTS.md`.

## Endpoints (porta 3011, todos em `/videos` exigem `Authorization: Bearer <jwt>`)

| Método | Rota | Resposta |
|---|---|---|
| POST | `/videos` (multipart, campo `videos`, 1..10 arquivos mp4/avi/mov/mkv/webm, ≤ `MAX_UPLOAD_MB`) | `202 { videos: [{ id, originalName, status }] }`; 400 formato/quantidade; 413 tamanho; 503 se o publish falhar (vídeo fica `FAILED`) |
| GET | `/videos` | `200 { videos: [VideoDto] }` ordenado por `createdAt desc`, cache Redis `videos:{userId}` (TTL 30s) |
| GET | `/videos/:id` | `VideoDto`; 404 se não existe ou é de outro usuário |
| GET | `/videos/:id/download` | stream `application/zip` (`frames_<nome>.zip`); 409 se status ≠ `DONE` |
| GET | `/health` | `{ status: "ok" }` |
| GET | `/metrics` | Prometheus (`fiapx_video_*` padrão, `fiapx_videos_uploaded_total`, `fiapx_videos_status_total{status}`) |

Upload vai para disco (`/tmp/fiapx-uploads`, multer diskStorage), sobe com `fPutObject` e o temporário é apagado sempre. A resposta só sai depois do publisher confirm.

## Mensageria

No startup declara toda a topologia do contrato (`fiapx.events`, `fiapx.dlx`, `video.processing` + DLQ, `video.status`, `notification.video-failed`), com reconexão por backoff exponencial (1s até 15s) se o broker ainda não subiu ou cair. Consome `video.status` com ack manual: `video.processing.started` → `PROCESSING`, `video.processed` → `DONE` (zipKey, frameCount), `video.failed` → `FAILED` (reason). Transição regressiva ou repetida é ignorada via `UPDATE ... WHERE status = ANY(origens válidas)`. Mensagem inválida → `nack` sem requeue; erro de banco → `nack` com requeue após 1s.

## Variáveis de ambiente

`PORT`, `DATABASE_URL`, `JWT_SECRET`, `RABBITMQ_URL`, `REDIS_URL`, `MINIO_ENDPOINT`, `MINIO_PORT`, `MINIO_USE_SSL`, `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY`, `MINIO_BUCKET_VIDEOS`, `MINIO_BUCKET_ZIPS`, `MAX_UPLOAD_MB`. Opcionais: `UPLOAD_TMP_DIR` (padrão `/tmp/fiapx-uploads`), `STATUS_PREFETCH` (padrão 10).

## Como testar

```bash
npm ci
npm run typecheck
npm test -- --coverage   # unitários + e2e HTTP com fakes em memória, threshold 80%
npm run test:bdd         # Cucumber: envio → PENDING → processed → DONE / failed → FAILED
```

Adapters que só embrulham libs (`pg-video.repository`, `pg-pool.provider`, `minio-object.storage`, `rabbitmq.client`, `redis-video.cache`) ficam fora da cobertura e estão listados em `collectCoverageFrom`.
