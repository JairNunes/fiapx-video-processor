import { loadWorkerConfig } from './worker-config';

describe('loadWorkerConfig', () => {
  it('uses defaults when env is empty', () => {
    const config = loadWorkerConfig({});
    expect(config).toEqual({
      port: 3012,
      rabbitmqUrl: 'amqp://fiapx:fiapx@localhost:5672',
      prefetch: 2,
      maxAttempts: 3,
      frameFps: 1,
      retryBackoffMs: 2000,
      tmpDir: '/tmp/fiapx',
      minio: {
        endPoint: 'localhost',
        port: 9000,
        useSSL: false,
        accessKey: 'fiapx',
        secretKey: 'fiapx12345',
        bucketVideos: 'fiapx-videos',
        bucketZips: 'fiapx-zips',
      },
    });
  });

  it('reads contract variables', () => {
    const config = loadWorkerConfig({
      PORT: '4000',
      RABBITMQ_URL: 'amqp://rabbitmq:5672',
      WORKER_PREFETCH: '5',
      WORKER_MAX_ATTEMPTS: '4',
      FRAME_FPS: '0.5',
      MINIO_ENDPOINT: 'minio',
      MINIO_PORT: '9001',
      MINIO_USE_SSL: 'TRUE',
      MINIO_ACCESS_KEY: 'k',
      MINIO_SECRET_KEY: 's',
      MINIO_BUCKET_VIDEOS: 'videos',
      MINIO_BUCKET_ZIPS: 'zips',
      WORKER_TMP_DIR: '/data',
      WORKER_RETRY_BACKOFF_MS: '10',
    });
    expect(config.port).toBe(4000);
    expect(config.rabbitmqUrl).toBe('amqp://rabbitmq:5672');
    expect(config.prefetch).toBe(5);
    expect(config.maxAttempts).toBe(4);
    expect(config.frameFps).toBe(0.5);
    expect(config.retryBackoffMs).toBe(10);
    expect(config.tmpDir).toBe('/data');
    expect(config.minio).toEqual({
      endPoint: 'minio',
      port: 9001,
      useSSL: true,
      accessKey: 'k',
      secretKey: 's',
      bucketVideos: 'videos',
      bucketZips: 'zips',
    });
  });

  it('treats blank values as absent', () => {
    expect(loadWorkerConfig({ WORKER_PREFETCH: ' ', FRAME_FPS: '', MINIO_ENDPOINT: '' }).prefetch).toBe(2);
  });

  it.each([
    ['WORKER_PREFETCH', '0'],
    ['WORKER_MAX_ATTEMPTS', 'abc'],
    ['PORT', '1.5'],
  ])('rejects invalid integer %s=%s', (name, value) => {
    expect(() => loadWorkerConfig({ [name]: value })).toThrow(name);
  });

  it.each(['0', '-1', 'x'])('rejects invalid FRAME_FPS=%s', (value) => {
    expect(() => loadWorkerConfig({ FRAME_FPS: value })).toThrow('FRAME_FPS');
  });
});
