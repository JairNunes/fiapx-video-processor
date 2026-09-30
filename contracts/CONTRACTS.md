# FIAP X — Contratos entre serviços (fonte da verdade)

Monorepo `fiapx-video-processor`. Cada serviço vive em `services/<nome>` e é um projeto NestJS 10 / TypeScript / Node 20 independente (package.json, package-lock.json, Dockerfile, testes e CI próprios). Nenhum serviço acessa o banco de outro. Comunicação síncrona só via HTTP pelo gateway (nginx); assíncrona via RabbitMQ.

## Serviços, portas e bancos

| Serviço | Porta HTTP | Banco Postgres | Outras dependências |
|---|---|---|---|
| auth-service | 3010 | `auth_db` | — |
| video-service | 3011 | `video_db` | RabbitMQ, MinIO, Redis |
| processor-worker | 3012 (só /health e /metrics) | — | RabbitMQ, MinIO, ffmpeg |
| notification-service | 3013 (só /health e /metrics) | `notification_db` | RabbitMQ, SMTP |

Gateway nginx em `:8080`: `/api/auth/*` → auth-service `/auth/*`; `/api/videos*` → video-service `/videos*`; `/` → frontend estático.

Todo serviço expõe `GET /health` (200 `{status:"ok"}`) e `GET /metrics` (formato Prometheus, `prom-client`, com `collectDefaultMetrics({ prefix: 'fiapx_<servico>_' })` + métricas de negócio abaixo).

## Variáveis de ambiente (nomes fixos)

| Variável | Usada por | Exemplo |
|---|---|---|
| `PORT` | todos | `3011` |
| `DATABASE_URL` | auth, video, notification | `postgres://fiapx:fiapx@postgres:5432/video_db` |
| `JWT_SECRET` | auth, video | `fiapx-dev-secret` |
| `JWT_EXPIRES_IN` | auth | `1h` |
| `RABBITMQ_URL` | video, worker, notification | `amqp://fiapx:fiapx@rabbitmq:5672` |
| `REDIS_URL` | video | `redis://redis:6379` |
| `MINIO_ENDPOINT` / `MINIO_PORT` / `MINIO_USE_SSL` | video, worker | `minio` / `9000` / `false` |
| `MINIO_ACCESS_KEY` / `MINIO_SECRET_KEY` | video, worker | `fiapx` / `fiapx12345` |
| `MINIO_BUCKET_VIDEOS` / `MINIO_BUCKET_ZIPS` | video, worker | `fiapx-videos` / `fiapx-zips` |
| `WORKER_PREFETCH` | worker | `2` (vídeos simultâneos por réplica) |
| `WORKER_MAX_ATTEMPTS` | worker | `3` |
| `FRAME_FPS` | worker | `1` |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_FROM` | notification | `mailhog` / `1025` / `no-reply@fiapx.local` |
| `MAX_UPLOAD_MB` | video | `500` |

## Autenticação

- auth-service: `POST /auth/register` `{ name, email, password }` → `201 { id, name, email }` (409 se e-mail existe; senha ≥ 6, bcrypt). `POST /auth/login` `{ email, password }` → `200 { accessToken, tokenType: "Bearer", expiresIn }` (401 se inválido). `GET /auth/me` (Bearer) → `{ id, name, email }`.
- JWT HS256 assinado com `JWT_SECRET`. Payload: `{ sub: userId, email, name }`.
- video-service valida o JWT localmente com o mesmo `JWT_SECRET` (não chama o auth-service). `userId = sub`, `userEmail = email`.

## video-service — API (todas exigem Bearer)

- `POST /videos` multipart, campo `videos` (1..10 arquivos; mp4, avi, mov, mkv, webm; ≤ `MAX_UPLOAD_MB`). Para cada arquivo: grava no MinIO (`fiapx-videos`, key `{userId}/{videoId}/{originalName}`), insere linha `PENDING`, publica `video.uploaded` com publisher confirm. Só responde depois do confirm: `202 { videos: [{ id, originalName, status: "PENDING" }] }`. Se o publish falhar, marca `FAILED` e responde 503.
- `GET /videos` → `200 { videos: [VideoDto] }` do usuário, ordenado por `createdAt desc`. Cache Redis `videos:{userId}` TTL 30s, invalidado em qualquer mudança de status daquele usuário.
- `GET /videos/:id` → `VideoDto` (404 se não existe ou é de outro usuário).
- `GET /videos/:id/download` → stream do zip (`application/zip`, `Content-Disposition: attachment; filename="frames_<originalName-sem-ext>.zip"`); 409 se status ≠ `DONE`.
- `VideoDto`: `{ id, originalName, status, frameCount, errorMessage, createdAt, updatedAt, downloadUrl }` (`downloadUrl` = `/api/videos/{id}/download` quando `DONE`, senão `null`).
- Status: `PENDING` → `PROCESSING` → `DONE` | `FAILED`. Transições regressivas são ignoradas (idempotência: um `PROCESSING` que chega depois de `DONE` não muda nada).

## RabbitMQ — topologia (todos declaram com EXATAMENTE estes argumentos, via `amqplib`)

- Exchange `fiapx.events`, tipo `topic`, `durable: true`.
- Exchange `fiapx.dlx`, tipo `topic`, `durable: true`.
- Fila `video.processing` (`durable: true`, `arguments: { 'x-dead-letter-exchange': 'fiapx.dlx', 'x-dead-letter-routing-key': 'video.processing.dlq' }`), bind em `fiapx.events` com `video.uploaded`. Consumida pelo processor-worker.
- Fila `video.processing.dlq` (`durable: true`), bind em `fiapx.dlx` com `video.processing.dlq`.
- Fila `video.status` (`durable: true`), bind em `fiapx.events` com `video.processing.started`, `video.processed`, `video.failed`. Consumida pelo video-service.
- Fila `notification.video-failed` (`durable: true`), bind em `fiapx.events` com `video.failed`. Consumida pelo notification-service.
- Publicação sempre `persistent: true`, `contentType: 'application/json'`, `messageId` = envelope.messageId, em canal de confirmação (`createConfirmChannel`).
- Consumo com `ack` manual e `prefetch`. Mensagem que não faz parse (JSON inválido/tipo desconhecido) → `nack(msg, false, false)` (vai pra DLQ quando a fila tiver DLX).

### Envelope

```json
{ "messageId": "uuid", "type": "video.uploaded", "occurredAt": "ISO-8601", "payload": { } }
```

### Payloads

- `video.uploaded` (video-service → worker): `{ videoId, userId, userEmail, originalName, storageKey, attempt }` (`attempt` começa em 1).
- `video.processing.started` (worker → video): `{ videoId, userId }`.
- `video.processed` (worker → video): `{ videoId, userId, zipKey, frameCount }` (`zipKey` = `{userId}/{videoId}.zip` no bucket `fiapx-zips`).
- `video.failed` (worker → video + notification): `{ videoId, userId, userEmail, originalName, reason }`.

### Regras do worker

1. Recebe `video.uploaded`, publica `video.processing.started`.
2. Baixa o vídeo do MinIO para `/tmp/fiapx/{videoId}`, roda `ffmpeg -i <video> -vf fps=<FRAME_FPS> -y frame_%04d.png`, zipa os PNGs (`archiver`), sobe o zip, publica `video.processed`, apaga a pasta temporária. Sempre `ack` no final.
3. Em erro: se `attempt < WORKER_MAX_ATTEMPTS`, republica `video.uploaded` com `attempt + 1` após backoff (`attempt * 2s`) e dá `ack`; senão publica `video.failed` com o motivo e dá `ack`. Zero frames extraídos também é erro.
4. Paralelismo: `prefetch(WORKER_PREFETCH)` por réplica + N réplicas (`docker compose up --scale processor-worker=3` / HPA no K8s).

### Regras do notification-service

- Consome `video.failed`, envia e-mail (nodemailer → SMTP) para `userEmail` com assunto `FIAP X — falha ao processar "<originalName>"`.
- Idempotência: tabela `notifications` com `video_id` único; se já notificou, só dá `ack`.

## Métricas de negócio (nomes fixos, usados no dashboard Grafana)

- auth: `fiapx_auth_registrations_total`, `fiapx_auth_logins_total{result="success|failure"}`.
- video: `fiapx_videos_uploaded_total`, `fiapx_videos_status_total{status}` (contador de transições aplicadas).
- worker: `fiapx_worker_videos_processed_total`, `fiapx_worker_videos_failed_total`, `fiapx_worker_retries_total`, `fiapx_worker_processing_seconds` (histogram), `fiapx_worker_in_progress` (gauge).
- notification: `fiapx_notifications_sent_total`, `fiapx_notifications_failed_total`.

## Banco (script em `infra/postgres/init.sql` — os serviços NÃO criam tabelas; usam `pg` com SQL puro)

- `auth_db.users (id uuid pk default gen_random_uuid(), name varchar(120) not null, email varchar(180) unique not null, password_hash varchar(100) not null, created_at timestamptz default now())`
- `video_db.videos (id uuid pk, user_id uuid not null, user_email varchar(180) not null, original_name varchar(255) not null, storage_key varchar(500) not null, status varchar(20) not null check in (PENDING,PROCESSING,DONE,FAILED), zip_key varchar(500), frame_count int, error_message text, created_at timestamptz default now(), updated_at timestamptz default now())` + índice `(user_id, created_at desc)`.
- `notification_db.notifications (id uuid pk default gen_random_uuid(), video_id uuid unique not null, user_email varchar(180) not null, channel varchar(20) not null default 'email', status varchar(20) not null, error text, created_at timestamptz default now())`

## Padrões de código (valem para todos os serviços)

- Clean Architecture enxuta: `src/domain` (entidades/regras puras), `src/application` (use cases + ports/interfaces), `src/infrastructure` (pg, amqplib, minio, redis, nodemailer, ffmpeg), `src/presentation` (controllers/consumers). Use cases dependem de interfaces (tokens de injeção), nunca de libs.
- **Sem comentários no código** (nem JSDoc).
- Testes Jest (`ts-jest`), unitários com mocks dos ports; `coverageThreshold` global de 80% (branches/functions/lines/statements) com `collectCoverageFrom` excluindo `main.ts`, `*.module.ts` e adapters de infraestrutura que só embrulham libs externas (liste-os explicitamente). `npm test -- --coverage` tem que passar.
- Scripts npm obrigatórios: `build`, `start`, `start:prod` (`node dist/main`), `test`, `test:cov`, `typecheck` (`tsc --noEmit`).
- Dockerfile multi-stage `node:20-alpine` (build → runtime com `npm ci --omit=dev`), usuário não-root, `HEALTHCHECK` com `wget -qO- http://localhost:$PORT/health`, `EXPOSE` da porta. Worker instala `ffmpeg` no runtime.
- `README.md` curto por serviço (responsabilidade, endpoints/filas, env vars, como testar).
