# notification-service

Avisa o usuário por e-mail quando o processamento de um vídeo falha.

## Responsabilidade

- Consome `video.failed` da fila `notification.video-failed` (exchange `fiapx.events`), com ack manual e `prefetch(10)`.
- No startup declara toda a topologia do contrato (`contracts/CONTRACTS.md`) e reconecta ao RabbitMQ com backoff exponencial.
- Idempotência por `video_id` na tabela `notification_db.notifications` (criada pelo `infra/postgres/init.sql`): vídeo já notificado recebe só `ack`.
- Envia e-mail HTML via SMTP (MailHog no ambiente local) com assunto `FIAP X — falha ao processar "<originalName>"`.
- Falha de SMTP grava `FAILED` com o erro e dá `ack`, sem loop. JSON inválido ou tipo desconhecido recebe `nack` sem requeue. Falha de banco devolve a mensagem para a fila após `NACK_RETRY_DELAY_MS`.

## HTTP (porta 3013)

- `GET /health` → `{ "status": "ok" }`
- `GET /metrics` → Prometheus (`fiapx_notification_*` padrão, `fiapx_notifications_sent_total`, `fiapx_notifications_failed_total`)

## Variáveis de ambiente

| Variável | Exemplo |
|---|---|
| `PORT` | `3013` |
| `DATABASE_URL` | `postgres://fiapx:fiapx@postgres:5432/notification_db` |
| `RABBITMQ_URL` | `amqp://fiapx:fiapx@rabbitmq:5672` |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_FROM` | `mailhog` / `1025` / `no-reply@fiapx.local` |
| `NACK_RETRY_DELAY_MS` (opcional) | `5000` |

## Como testar

```bash
npm install
npm run typecheck
npm run build
npm test -- --coverage
```

Adapters que só embrulham bibliotecas (`nodemailer.mailer.ts`, `pg.pool.ts`, `rabbitmq.client.ts`) ficam fora da cobertura.

Para ver o e-mail de ponta a ponta, suba o `docker compose` na raiz, force a falha de um vídeo (ex.: arquivo corrompido) e abra a caixa do MailHog em `http://localhost:8025`.
