# FIAP X — Sistema de Processamento de Vídeos

Hackathon da Pós Tech FIAP (SOAT, Fase 5) — Grupo 65.

O usuário envia um ou vários vídeos, o sistema extrai um frame por segundo e devolve um `.zip` com as imagens. O projeto base entregue aos investidores (um único binário Go que roda o `ffmpeg` dentro da requisição HTTP) foi reescrito como um conjunto de microsserviços orientados a eventos, com autenticação, persistência, fila, processamento paralelo, notificação de erro, testes, CI/CD e monitoramento.

## Arquitetura

```
                ┌──────────────────────────── gateway (nginx :8080) ────────────────────────────┐
 navegador ───► │  /            → frontend estático                                             │
                │  /api/auth/*  → auth-service                                                  │
                │  /api/videos* → video-service                                                 │
                └───────────────────────────────────────────────────────────────────────────────┘

 auth-service ──► Postgres auth_db              video-service ──► Postgres video_db
   (JWT HS256)                                        │  │  └────► Redis (cache da listagem)
                                                      │  └───────► MinIO fiapx-videos
                                     video.uploaded   ▼
                                   ┌──────────── RabbitMQ (exchange fiapx.events) ────────────┐
                                   │                                                          │
                     fila video.processing (DLQ)                         fila video.status   fila notification.video-failed
                                   ▼                                              ▲                     │
                     processor-worker × N (ffmpeg + zip) ── started/processed/failed                    ▼
                                   └──► MinIO fiapx-zips                                   notification-service ──► SMTP (MailHog)
                                                                                                 └──► Postgres notification_db

 Prometheus ◄── /metrics de todos os serviços + RabbitMQ  ──►  Grafana (dashboard "FIAP X — Visão geral")
```

| Serviço | Responsabilidade | Dados |
|---|---|---|
| [auth-service](services/auth-service) | cadastro, login (bcrypt) e emissão de JWT | Postgres `auth_db` |
| [video-service](services/video-service) | upload para o MinIO, registro `PENDING`, publicação do evento, listagem de status, download do zip, atualização de status pelos eventos | Postgres `video_db` + Redis |
| [processor-worker](services/processor-worker) | consome a fila, extrai frames com ffmpeg, gera o zip, publica o resultado; retry com backoff e DLQ | stateless (MinIO) |
| [notification-service](services/notification-service) | envia e-mail quando o processamento falha, com idempotência | Postgres `notification_db` |

Contratos entre serviços (API, eventos, filas, variáveis de ambiente, métricas): [contracts/CONTRACTS.md](contracts/CONTRACTS.md).

### Como cada requisito é atendido

| Requisito | Solução |
|---|---|
| Processar mais de um vídeo ao mesmo tempo | Upload aceita até 10 arquivos por requisição. Workers são consumidores concorrentes da fila `video.processing`, cada um com `prefetch` configurável; escala horizontal por réplica (`--scale` no Compose, HPA no Kubernetes). |
| Não perder requisição em pico | O upload só responde `202` depois que o vídeo está no MinIO, a linha está no banco e o broker confirmou a mensagem (publisher confirms, fila durável, mensagem persistente). Pico vira fila, não erro. Falha no worker → até 3 tentativas com backoff → evento `video.failed`. Mensagem inválida → DLQ. Ack manual: se um worker morrer no meio, a mensagem volta para outro. |
| Protegido por usuário e senha | auth-service com senha em bcrypt e JWT; video-service valida o token em todas as rotas e só mostra os vídeos do dono. |
| Listagem de status por usuário | `GET /api/videos` com `PENDING → PROCESSING → DONE / FAILED`, cache Redis invalidado a cada mudança; transições regressivas são ignoradas (idempotência). |
| Notificação em caso de erro | `video.failed` → notification-service → e-mail (MailHog em desenvolvimento), registrado em banco para não duplicar. |
| Persistência | Postgres (um banco por serviço, nenhum serviço acessa o banco de outro), MinIO para arquivos, volumes para RabbitMQ e Redis. |
| Arquitetura escalável | Serviços stateless atrás do gateway, comunicação assíncrona, armazenamento de objetos compartilhado, HPA para worker e video-service. |
| Testes | Jest com cobertura mínima de 80% obrigatória por serviço + BDD (Cucumber) do ciclo de vida do vídeo + smoke test ponta a ponta. |
| CI/CD | GitHub Actions por serviço (typecheck, testes, cobertura, build, imagem no GHCR) + deploy em cluster Kubernetes efêmero (kind) com smoke test. |
| Monitoramento | Prometheus + Grafana com dashboard provisionado (throughput, falhas, retries, p50/p95 de processamento, profundidade das filas, serviços no ar). |

## Stack

NestJS 10 / TypeScript / Node 20 · PostgreSQL 16 · Redis 7 · RabbitMQ 3.13 · MinIO (S3 compatível) · ffmpeg · nginx · Prometheus · Grafana · MailHog · Docker Compose · Kubernetes · GitHub Actions. Tudo roda local, sem custo de nuvem.

## Como rodar

Pré-requisitos: Docker com Compose, `jq` e `ffmpeg` (só para gerar vídeos de exemplo).

```bash
docker compose up -d --build
./scripts/smoke-test.sh samples/video-1.mp4   # depois de ./scripts/gerar-videos.sh
./scripts/demo.sh                              # 8 vídeos em paralelo + 1 corrompido
docker compose up -d --scale processor-worker=4
```

| Endereço | O quê |
|---|---|
| http://localhost:8080 | aplicação (cadastro, login, upload, status, download) |
| http://localhost:15672 | RabbitMQ (fiapx / fiapx) |
| http://localhost:9001 | MinIO (fiapx / fiapx12345) |
| http://localhost:8025 | MailHog (e-mails de erro) |
| http://localhost:9090 | Prometheus |
| http://localhost:3030 | Grafana (admin / admin) |

### Kubernetes

```bash
kubectl apply -k k8s
kubectl -n fiapx get pods
```

Manifests em [k8s/](k8s): namespace, ConfigMap/Secret, Postgres (StatefulSet com o `init.sql`), Redis, RabbitMQ, MinIO + Job de criação de buckets, MailHog, os 4 serviços com probes e limites, gateway NodePort 30080 e HPA (worker 2–10, video-service 2–6).

## Scripts de criação de recursos

- [infra/postgres/init.sql](infra/postgres/init.sql) — cria `auth_db`, `video_db`, `notification_db`, tabelas e índices.
- [infra/minio/create-buckets.sh](infra/minio/create-buckets.sh) — cria os buckets `fiapx-videos` e `fiapx-zips`.
- Topologia do RabbitMQ (exchanges, filas, DLQ, bindings) declarada de forma idempotente por cada serviço no startup, conforme [contracts/CONTRACTS.md](contracts/CONTRACTS.md).
- [infra/prometheus](infra/prometheus) e [infra/grafana](infra/grafana) — scrape e dashboard provisionados.

## API

| Método | Rota | Descrição |
|---|---|---|
| POST | `/api/auth/register` | `{ name, email, password }` → 201 |
| POST | `/api/auth/login` | `{ email, password }` → `{ accessToken }` |
| GET | `/api/auth/me` | dados do usuário logado |
| POST | `/api/videos` | multipart `videos` (1–10 arquivos) → 202 |
| GET | `/api/videos` | vídeos do usuário com status |
| GET | `/api/videos/:id` | status de um vídeo |
| GET | `/api/videos/:id/download` | zip com os frames |
