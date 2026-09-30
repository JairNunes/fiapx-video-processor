import { loadConfig } from '../../src/config';
import { backoffDelay, defaultSleep, describeError, retryWithBackoff } from '../../src/infrastructure/messaging/retry';
import {
  assertTopology,
  DLX_EXCHANGE,
  EVENTS_EXCHANGE,
  publishOptions,
  TopologyChannel,
} from '../../src/infrastructure/messaging/topology';
import { PromMetrics } from '../../src/infrastructure/observability/prom-metrics';
import { mapVideoRow } from '../../src/infrastructure/persistence/video.row-mapper';
import { SystemClock, UuidGenerator } from '../../src/infrastructure/system';

describe('topologia RabbitMQ', () => {
  it('declara exchanges, filas e binds com os argumentos do contrato', async () => {
    const calls: unknown[][] = [];
    const channel: TopologyChannel = {
      assertExchange: async (...args) => calls.push(['exchange', ...args]),
      assertQueue: async (...args) => calls.push(['queue', ...args]),
      bindQueue: async (...args) => calls.push(['bind', ...args]),
    };

    await assertTopology(channel);

    expect(calls).toEqual([
      ['exchange', EVENTS_EXCHANGE, 'topic', { durable: true }],
      ['exchange', DLX_EXCHANGE, 'topic', { durable: true }],
      [
        'queue',
        'video.processing',
        {
          durable: true,
          arguments: { 'x-dead-letter-exchange': 'fiapx.dlx', 'x-dead-letter-routing-key': 'video.processing.dlq' },
        },
      ],
      ['bind', 'video.processing', 'fiapx.events', 'video.uploaded'],
      ['queue', 'video.processing.dlq', { durable: true }],
      ['bind', 'video.processing.dlq', 'fiapx.dlx', 'video.processing.dlq'],
      ['queue', 'video.status', { durable: true }],
      ['bind', 'video.status', 'fiapx.events', 'video.processing.started'],
      ['bind', 'video.status', 'fiapx.events', 'video.processed'],
      ['bind', 'video.status', 'fiapx.events', 'video.failed'],
      ['queue', 'notification.video-failed', { durable: true }],
      ['bind', 'notification.video-failed', 'fiapx.events', 'video.failed'],
    ]);
  });

  it('publica persistente em JSON com messageId', () => {
    expect(publishOptions('abc')).toEqual({ persistent: true, contentType: 'application/json', messageId: 'abc' });
  });
});

describe('retryWithBackoff', () => {
  it('calcula backoff exponencial com teto', () => {
    expect(backoffDelay(1, 100, 1000)).toBe(100);
    expect(backoffDelay(3, 100, 1000)).toBe(400);
    expect(backoffDelay(10, 100, 1000)).toBe(1000);
  });

  it('tenta até conseguir', async () => {
    const operation = jest.fn().mockRejectedValueOnce(new Error('1')).mockRejectedValueOnce(new Error('2')).mockResolvedValue('ok');
    const onRetry = jest.fn();
    const sleep = jest.fn().mockResolvedValue(undefined);

    await expect(retryWithBackoff(operation, { baseDelayMs: 10, maxDelayMs: 100, onRetry, sleep })).resolves.toBe('ok');
    expect(sleep.mock.calls).toEqual([[10], [20]]);
    expect(onRetry).toHaveBeenCalledTimes(2);
  });

  it('desiste após maxAttempts', async () => {
    const operation = jest.fn().mockRejectedValue(new Error('down'));
    await expect(retryWithBackoff(operation, { baseDelayMs: 0, maxDelayMs: 0, maxAttempts: 2 })).rejects.toThrow('down');
    expect(operation).toHaveBeenCalledTimes(2);
  });

  it('descreve erros', () => {
    expect(describeError(Object.assign(new Error(''), { code: 'ECONNREFUSED' }))).toBe('ECONNREFUSED Error');
    expect(describeError(new Error('falhou'))).toBe('falhou');
    expect(describeError('texto')).toBe('texto');
  });

  it('sleep padrão resolve', async () => {
    await expect(defaultSleep(0)).resolves.toBeUndefined();
  });
});

describe('config', () => {
  it('usa padrões', () => {
    const config = loadConfig({});
    expect(config.port).toBe(3011);
    expect(config.maxUploadMb).toBe(500);
    expect(config.minio.useSSL).toBe(false);
    expect(config.buckets).toEqual({ videos: 'fiapx-videos', zips: 'fiapx-zips' });
    expect(config.uploadDir).toBe('/tmp/fiapx-uploads');
  });

  it('lê variáveis de ambiente', () => {
    const config = loadConfig({
      PORT: '4000',
      DATABASE_URL: 'postgres://x',
      JWT_SECRET: 's',
      RABBITMQ_URL: 'amqp://x',
      REDIS_URL: 'redis://x',
      MINIO_ENDPOINT: 'minio',
      MINIO_PORT: '9001',
      MINIO_USE_SSL: 'true',
      MINIO_ACCESS_KEY: 'a',
      MINIO_SECRET_KEY: 'b',
      MINIO_BUCKET_VIDEOS: 'v',
      MINIO_BUCKET_ZIPS: 'z',
      MAX_UPLOAD_MB: '10',
      UPLOAD_TMP_DIR: '/data',
      STATUS_PREFETCH: '3',
    });
    expect(config).toMatchObject({
      port: 4000,
      databaseUrl: 'postgres://x',
      jwtSecret: 's',
      rabbitmqUrl: 'amqp://x',
      redisUrl: 'redis://x',
      minio: { endPoint: 'minio', port: 9001, useSSL: true, accessKey: 'a', secretKey: 'b' },
      buckets: { videos: 'v', zips: 'z' },
      maxUploadMb: 10,
      uploadDir: '/data',
      statusPrefetch: 3,
    });
  });

  it('ignora números inválidos', () => {
    expect(loadConfig({ PORT: 'abc', MAX_UPLOAD_MB: '' }).port).toBe(3011);
    expect(loadConfig({ MAX_UPLOAD_MB: '-1' }).maxUploadMb).toBe(500);
  });
});

describe('PromMetrics', () => {
  it('expõe métricas de negócio e padrão', async () => {
    const metrics = new PromMetrics();
    metrics.videoUploaded();
    metrics.statusApplied('DONE');
    metrics.statusApplied('DONE');

    const output = await metrics.render();

    expect(output).toContain('fiapx_videos_uploaded_total 1');
    expect(output).toContain('fiapx_videos_status_total{status="DONE"} 2');
    expect(output).toContain('fiapx_video_process_cpu_seconds_total');
    expect(metrics.contentType()).toContain('text/plain');
  });
});

describe('mapVideoRow', () => {
  it('converte linha do postgres', () => {
    const video = mapVideoRow({
      id: 'v',
      user_id: 'u',
      user_email: 'e',
      original_name: 'a.mp4',
      storage_key: 'k',
      status: 'DONE',
      zip_key: 'z',
      frame_count: '4' as unknown as number,
      error_message: null,
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: new Date('2026-01-02T00:00:00.000Z'),
    });
    expect(video).toMatchObject({ id: 'v', userId: 'u', status: 'DONE', frameCount: 4, zipKey: 'z' });
    expect(video.createdAt.toISOString()).toBe('2026-01-01T00:00:00.000Z');
    expect(mapVideoRow({ frame_count: null, created_at: 0, updated_at: 0 } as never).frameCount).toBeNull();
  });
});

describe('system', () => {
  it('gera uuid e data', () => {
    expect(new UuidGenerator().next()).toMatch(/^[0-9a-f-]{36}$/);
    expect(new SystemClock().now()).toBeInstanceOf(Date);
  });
});
