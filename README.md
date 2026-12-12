# fiapx-video-processor

Event-driven video processing: a user uploads videos, a pool of workers extracts frames with ffmpeg (one per second by default) and packs them into a zip, and the user downloads the result or gets an e-mail if processing fails.

[![CI: auth-service](https://github.com/JairNunes/fiapx-video-processor/actions/workflows/auth-service.yml/badge.svg)](https://github.com/JairNunes/fiapx-video-processor/actions/workflows/auth-service.yml) [![CI: video-service](https://github.com/JairNunes/fiapx-video-processor/actions/workflows/video-service.yml/badge.svg)](https://github.com/JairNunes/fiapx-video-processor/actions/workflows/video-service.yml) [![CI: processor-worker](https://github.com/JairNunes/fiapx-video-processor/actions/workflows/processor-worker.yml/badge.svg)](https://github.com/JairNunes/fiapx-video-processor/actions/workflows/processor-worker.yml) [![CI: notification-service](https://github.com/JairNunes/fiapx-video-processor/actions/workflows/notification-service.yml/badge.svg)](https://github.com/JairNunes/fiapx-video-processor/actions/workflows/notification-service.yml) [![CI: deploy-k8s](https://github.com/JairNunes/fiapx-video-processor/actions/workflows/deploy-k8s.yml/badge.svg)](https://github.com/JairNunes/fiapx-video-processor/actions/workflows/deploy-k8s.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue?style=flat-square)](LICENSE) ![NestJS](https://img.shields.io/badge/NestJS-10-E0234E?style=flat-square&logo=nestjs&logoColor=white) ![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white) ![RabbitMQ](https://img.shields.io/badge/RabbitMQ-3.13-FF6600?style=flat-square&logo=rabbitmq&logoColor=white) ![Kubernetes](https://img.shields.io/badge/Kubernetes-kustomize%20%2B%20HPA-326CE5?style=flat-square&logo=kubernetes&logoColor=white)

## What this project shows

- **An upload is acknowledged only after it is stored and queued.** The API returns `202` once the file is in object storage, the row is in Postgres and RabbitMQ has confirmed the publish. If the publish fails, the video is marked `FAILED` and the request returns `503`. See [upload-videos.use-case.ts](services/video-service/src/application/use-cases/upload-videos.use-case.ts).
- **Failures have a defined path.** The worker retries with backoff by republishing the message with `attempt + 1`, emits `video.failed` when attempts run out, and rejects messages it cannot parse to a dead-letter queue. See [process-video.use-case.ts](services/processor-worker/src/application/process-video.use-case.ts) and [video-processing.consumer.ts](services/processor-worker/src/presentation/video-processing.consumer.ts).
- **Consumers are idempotent.** A video status only moves forward, enforced by one conditional `UPDATE`, so duplicate or late events change nothing. Failure e-mails are deduplicated by a unique `video_id`. See [pg-video.repository.ts](services/video-service/src/infrastructure/persistence/pg-video.repository.ts) and [pg-notification.repository.ts](services/notification-service/src/infrastructure/database/pg-notification.repository.ts).
- **Ports and adapters in all four services.** Use cases depend on interfaces, so the tests run against in-memory fakes without containers. See the worker [ports](services/processor-worker/src/application/ports) and the video-service [fakes](services/video-service/test/fakes/in-memory.ts).
- **The full stack is exercised in CI.** One workflow builds the images, applies the Kubernetes manifests to a kind cluster and runs an end-to-end smoke test. See [deploy-k8s.yml](.github/workflows/deploy-k8s.yml) and [smoke-test.sh](scripts/smoke-test.sh).

## Demo

The web UI after a batch upload, and the provisioned Grafana dashboard after a few minutes of load. Both images come from the real stack: the [screenshots workflow](.github/workflows/screenshots.yml) starts it on a CI runner, drives the UI with a headless browser and saves them.

![Upload web UI](docs/images/web-ui.png)

![Grafana dashboard](docs/images/grafana.png)

## Architecture

```mermaid
flowchart LR
  browser["Browser"] --> gateway["nginx gateway :8080<br/>static UI and /api proxy"]
  gateway --> auth["auth-service"] & video["video-service"]
  subgraph broker["RabbitMQ"]
    events{{"exchange fiapx.events, topic"}} -- "video.uploaded" --> qproc["queue video.processing"]
    events -- "video.processing.started, video.processed, video.failed" --> qstatus["queue video.status"]
    events -- "video.failed" --> qnotif["queue notification.video-failed"]
    qproc -. "nack without requeue" .-> dlx{{"exchange fiapx.dlx, topic"}}
    dlx -- "video.processing.dlq" --> qdlq["queue video.processing.dlq"]
  end
  video -- "video.uploaded, with publisher confirm" --> events
  qproc --> worker["processor-worker x N<br/>ffmpeg and zip"]
  worker -- "status events, or video.uploaded with attempt + 1" --> events
  qstatus --> video
  qnotif --> notif["notification-service"]
  auth --> authdb[("Postgres auth_db")]
  video --> videodb[("Postgres video_db")] & redis[("Redis, list cache")]
  video & worker --> videos[("MinIO fiapx-videos")] & zips[("MinIO fiapx-zips")]
  notif --> notifdb[("Postgres notification_db")] & smtp["SMTP, MailHog locally"]
```

- nginx is the only entry point. It serves the static UI and proxies `/api/auth/*` and `/api/videos*` ([nginx.conf](infra/nginx/nginx.conf)). Services talk to each other only through RabbitMQ, and none reads another service's database.
- The three services that use RabbitMQ declare the same exchanges, queues and bindings at startup, and a unit test in each one pins the arguments ([topology.ts](services/processor-worker/src/infrastructure/rabbitmq/topology.ts)). `video.processing` has competing consumers: each worker replica holds up to `WORKER_PREFETCH` messages (2 by default) with manual ack, so a message held by a replica that dies is redelivered.
- Every service exposes `/health` and `/metrics`. Prometheus scrapes the services and RabbitMQ ([prometheus.yml](infra/prometheus/prometheus.yml)), and Grafana loads a provisioned dashboard with throughput, failures, retries, p50/p95 processing time and queue depth ([fiapx-overview.json](infra/grafana/dashboards/fiapx-overview.json)).
- The HTTP API, event payloads, queue arguments and metric names are specified in [contracts/CONTRACTS.md](contracts/CONTRACTS.md). That document and the log messages are in Portuguese.

```mermaid
sequenceDiagram
  participant U as User
  participant V as video-service
  participant R as RabbitMQ
  participant W as processor-worker
  participant N as notification-service
  U->>V: POST /api/videos with JWT, 1 to 10 files
  V->>V: put file in MinIO, insert row as PENDING
  V->>R: publish video.uploaded and wait for confirm
  V-->>U: 202 Accepted
  R->>W: video.uploaded from queue video.processing
  W->>W: publish video.processing.started, download, extract frames, zip, upload zip
  alt frames extracted
    W->>R: video.processed
    R->>V: status DONE, the user can download the zip
  else still failing after the last attempt
    W->>R: video.failed
    R->>V: status FAILED
    R->>N: video.failed from queue notification.video-failed
    N-->>U: failure e-mail over SMTP
  end
```

## Tech stack

- **Services:** NestJS 10, TypeScript 5, Node.js 20, amqplib, `pg` with plain SQL, prom-client; tests with Jest, supertest and Cucumber
- **Infrastructure:** RabbitMQ 3.13, PostgreSQL 16, Redis 7, MinIO (S3-compatible), ffmpeg, nginx 1.27, MailHog
- **Operations:** Docker Compose, Kubernetes with kustomize and HPA, Prometheus 2.54, Grafana 11.2, GitHub Actions, GHCR

## Run it locally

Requirements: Docker with Compose. The helper scripts also need `curl`, `jq`, `unzip` and `ffmpeg` on the host. The credentials in [docker-compose.yml](docker-compose.yml) and [k8s/00-namespace-config.yaml](k8s/00-namespace-config.yaml) are defaults for local development only; replace them before running this anywhere else.

```bash
docker compose up -d --build                  # full stack, two worker replicas
./scripts/gerar-videos.sh                     # generate sample videos into samples/
./scripts/smoke-test.sh samples/video-1.mp4   # register, login, upload, wait for DONE, download the zip
./scripts/demo.sh                             # upload every sample in parallel plus one corrupted file
docker compose up -d --scale processor-worker=4
```

| URL | What |
|---|---|
| http://localhost:8080 | Web UI and API gateway |
| http://localhost:15672 | RabbitMQ management |
| http://localhost:9001 | MinIO console |
| http://localhost:8025 | MailHog inbox with the failure e-mails |
| http://localhost:9090 | Prometheus |
| http://localhost:3030 | Grafana, opens on the dashboard with anonymous read access |

Kubernetes: the manifests expect the `ghcr.io/jairnunes/fiapx-*:latest` images. On a local kind cluster, build and `kind load` them first, as [deploy-k8s.yml](.github/workflows/deploy-k8s.yml) does. Then run `kubectl apply -k k8s` and `kubectl -n fiapx port-forward svc/gateway 8080:80`.

## Tests

Each service is an independent npm project. From `services/<name>`:

```bash
npm ci && npm run typecheck
npm test -- --coverage   # Jest, fails below 80% global coverage
npm run test:bdd         # video-service only: Cucumber
```

- **Unit and HTTP:** use cases, domain rules, message parsers and consumers run with fakes or mocks behind the ports. [auth-service](services/auth-service/test/auth.e2e.spec.ts) and [video-service](services/video-service/test/unit/app.e2e.spec.ts) also run supertest against the Nest application wired with in-memory fakes. No real Postgres or RabbitMQ.
- **BDD:** three Cucumber scenarios for the video lifecycle (success, failure, late event), in Portuguese Gherkin: [ciclo-de-vida-do-video.feature](services/video-service/features/ciclo-de-vida-do-video.feature).
- **Integration and end to end:** [ffmpeg-pipeline.integration.spec.ts](services/processor-worker/test/ffmpeg-pipeline.integration.spec.ts) runs the real ffmpeg and zip adapters, and is skipped when `ffmpeg` is not on the `PATH`. [smoke-test.sh](scripts/smoke-test.sh) checks a running stack from the outside; CI runs it against the kind cluster.

## Project structure

```
services/
├── auth-service/           # register, login, JWT issuing (Postgres auth_db)
├── video-service/          # upload, status, download; consumes status events
├── processor-worker/       # queue consumer: ffmpeg frames, zip, retries
└── notification-service/   # failure e-mails, deduplicated per video
frontend/                   # static web UI served by nginx
infra/                      # nginx, Postgres init SQL, MinIO buckets, Prometheus, Grafana
k8s/                        # kustomize manifests: config, infrastructure, apps, HPA
contracts/                  # API, events, queues and metric names shared by the services
scripts/                    # sample generator, smoke test, parallel demo, README screenshots
```

## Design decisions and trade-offs

- **Ports and adapters.** Each service has `src/domain`, `src/application` (use cases and ports), `src/infrastructure` (adapters) and `src/presentation`. Use cases depend on port interfaces, not on `pg`, `amqplib` or the MinIO client, and are bound to adapters in the Nest module ([app.module.ts](services/processor-worker/src/app.module.ts)). This lets the tests run without containers. It costs extra files and wiring, and the thin adapters are excluded from the coverage gate ([jest.config.js](services/processor-worker/jest.config.js)), so most database, broker and storage adapters have no automated test besides the smoke test.
- **Accept first, process later, with publisher confirms.** The HTTP request only stores and enqueues, so a burst of uploads becomes queue depth. Every publish uses a confirm channel, persistent messages and durable queues ([rabbitmq.client.ts](services/video-service/src/infrastructure/messaging/rabbitmq.client.ts)). There is no transactional outbox: a crash between the insert and the publish leaves a `PENDING` row with no message, and nothing reconciles it.
- **Retry in the worker, dead-letter queue for poison messages.** After a failed attempt the worker waits `attempt x 2 s`, republishes `video.uploaded` with `attempt + 1` and acks the original. After `WORKER_MAX_ATTEMPTS` (3 by default) it publishes `video.failed`. Messages that cannot be parsed, or whose result events cannot be published, are rejected to `fiapx.dlx` and land in `video.processing.dlq`. The wait happens in-process and holds a prefetch slot, and nothing consumes the dead-letter queue; it has to be inspected by hand.
- **At-least-once delivery, idempotent consumers.** Status changes are a single `UPDATE ... WHERE status = ANY(allowed)` ([video.ts](services/video-service/src/domain/video.ts)), the zip key is derived from the user and video ids, and notifications use a unique `video_id` with `ON CONFLICT DO NOTHING`. The notification check runs before the send, so two consumers racing on the same event could both send; the service runs as one replica. A failed SMTP send is recorded and not retried.
- **Autoscaling on CPU.** The HPA scales processor-worker from 2 to 10 replicas and video-service from 2 to 6 at 70% average CPU ([30-hpa.yaml](k8s/30-hpa.yaml)). CPU is a workable signal because frame extraction is CPU-bound, and it needs nothing beyond metrics-server. Queue depth would be the better signal for a queue consumer; that needs KEDA or a custom metrics adapter, which is not here. The manifests do not install metrics-server either.
- **JWT verified locally.** video-service checks the HS256 signature itself instead of calling auth-service on each request ([jwt-auth.guard.ts](services/video-service/src/presentation/http/jwt-auth.guard.ts)). The cost is a secret shared by two services and no revocation before the token expires.

### Known limits

- **Runs locally only.** Nothing is deployed to a cloud. The CI deploy targets a kind cluster that lives for one workflow run.
- **Single instances.** Postgres, RabbitMQ, Redis and MinIO run as one replica each, and one Postgres instance hosts the three databases. In Kubernetes only Postgres has a persistent volume claim; RabbitMQ, Redis and MinIO lose their data when the pod restarts ([10-infra.yaml](k8s/10-infra.yaml)).
- **No TLS, no secret manager, no migrations.** The Kubernetes Secret is a plain manifest with the same development values. Tables come from [init.sql](infra/postgres/init.sql) on first start, and the same SQL is copied into a Kubernetes ConfigMap.
- **Observability stops at dashboards.** Prometheus and Grafana exist only in the Compose stack, with no alert rules and no tracing. The Kubernetes pods carry scrape annotations, but the manifests deploy no Prometheus.

## CI/CD

- **Per service** ([auth-service.yml](.github/workflows/auth-service.yml), [video-service.yml](.github/workflows/video-service.yml), [processor-worker.yml](.github/workflows/processor-worker.yml), [notification-service.yml](.github/workflows/notification-service.yml)): runs on push and pull request to `main` when that service's folder or its workflow file changes. It runs `npm ci`, typecheck, Jest with the 80% coverage gate (plus Cucumber in video-service) and the build. A second job builds the Docker image. On push to `main` the image goes to GitHub Container Registry as `ghcr.io/jairnunes/fiapx-<service>`, tagged with `latest` and the commit SHA; pull requests build it without pushing.
- **Gateway** ([gateway.yml](.github/workflows/gateway.yml)): on push to `main` that touches `frontend/` or `infra/nginx/`, builds the nginx image with the UI and pushes it to GHCR.
- **Deploy** ([deploy-k8s.yml](.github/workflows/deploy-k8s.yml)): on every push to `main`. It validates the manifests with kubeconform and the Compose file with `docker compose config`, builds the five images, creates a kind cluster inside the runner, loads the images, applies `k8s/`, waits for every rollout and runs the smoke test through a port-forward. The cluster is discarded with the runner, and nothing is deployed to a long-lived environment.
- **Screenshots** ([screenshots.yml](.github/workflows/screenshots.yml)): manual, and on pull requests that change the capture script. It starts the Compose stack on the runner, uploads videos through the UI and the API ([capture.js](scripts/screenshots/capture.js)) and publishes the two README images as an artifact.
- **Manual:** every workflow can also be started with `workflow_dispatch`.

## Context

Started as the final hackathon project of a postgraduate program in software architecture (FIAP, 2026). I keep it public as a sample of how I design and build.

## License

MIT. See [LICENSE](LICENSE).
