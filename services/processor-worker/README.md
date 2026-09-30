# processor-worker

Worker assíncrono do FIAP X. Consome `video.uploaded`, extrai 1 frame a cada `1/FRAME_FPS` segundo com `ffmpeg`, zipa os PNGs e publica o resultado. HTTP só para `GET /health` e `GET /metrics` (porta 3012).

## Fluxo

1. Consome a fila `video.processing` (ack manual, `prefetch(WORKER_PREFETCH)`).
2. Publica `video.processing.started`.
3. Baixa `storageKey` do bucket `MINIO_BUCKET_VIDEOS` para `/tmp/fiapx/{videoId}`.
4. `ffmpeg -i <video> -vf fps=<FRAME_FPS> -y frame_%04d.png`; zero frames é erro.
5. Zipa os PNGs (`archiver`) e sobe em `MINIO_BUCKET_ZIPS` como `{userId}/{videoId}.zip`.
6. Publica `video.processed` e dá `ack`. A pasta temporária é apagada sempre, com ou sem erro.

Em erro: se `attempt < WORKER_MAX_ATTEMPTS`, espera `attempt * 2s`, republica `video.uploaded` com `attempt + 1` e dá `ack`; senão publica `video.failed` e dá `ack`. Mensagem inválida (JSON quebrado, tipo desconhecido, campo faltando) vai para a DLQ via `nack(msg, false, false)`. Se a própria publicação no RabbitMQ falhar, a mensagem também vai para a DLQ.

No startup garante o bucket de zips e declara toda a topologia do contrato, com retry e backoff exponencial. `/health` só responde depois que MinIO e RabbitMQ estão prontos. Se a conexão com o RabbitMQ cair em runtime, o processo sai com código 1 para o orquestrador reiniciar (`restart: unless-stopped` / K8s).

## Filas e eventos

| Direção | Fila / exchange | Routing key |
|---|---|---|
| consome | `video.processing` | `video.uploaded` |
| publica | `fiapx.events` | `video.processing.started`, `video.processed`, `video.failed`, `video.uploaded` (retry) |

## Variáveis de ambiente

`PORT` (3012), `RABBITMQ_URL`, `MINIO_ENDPOINT`, `MINIO_PORT`, `MINIO_USE_SSL`, `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY`, `MINIO_BUCKET_VIDEOS`, `MINIO_BUCKET_ZIPS`, `WORKER_PREFETCH` (2), `WORKER_MAX_ATTEMPTS` (3), `FRAME_FPS` (1).

Opcionais: `WORKER_TMP_DIR` (`/tmp/fiapx`), `WORKER_RETRY_BACKOFF_MS` (2000, base do backoff `attempt * base`).

## Métricas

`fiapx_worker_videos_processed_total`, `fiapx_worker_videos_failed_total`, `fiapx_worker_retries_total`, `fiapx_worker_processing_seconds` (histogram, uma observação por tentativa), `fiapx_worker_in_progress` (gauge) e as métricas padrão com prefixo `fiapx_worker_`.

## Testes

```bash
npm install
npm run typecheck
npm test -- --coverage
```

O teste de integração `test/ffmpeg-pipeline.integration.spec.ts` gera um vídeo de 3s com `ffmpeg -f lavfi -i testsrc` e roda o extrator e o zip de verdade; é pulado quando `ffmpeg` não está no PATH. Adapters que só embrulham libs (`minio-storage.adapter`, `ffmpeg-frame-extractor`, `zip-archiver`, `fs-workspace`) ficam fora da cobertura.

Escala horizontal: `docker compose up --scale processor-worker=3`.
