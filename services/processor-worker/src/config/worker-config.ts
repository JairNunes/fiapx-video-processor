export interface MinioConfig {
  endPoint: string;
  port: number;
  useSSL: boolean;
  accessKey: string;
  secretKey: string;
  bucketVideos: string;
  bucketZips: string;
}

export interface WorkerConfig {
  port: number;
  rabbitmqUrl: string;
  prefetch: number;
  maxAttempts: number;
  frameFps: number;
  retryBackoffMs: number;
  tmpDir: string;
  minio: MinioConfig;
}

type Env = Record<string, string | undefined>;

function positiveInt(env: Env, name: string, fallback: number): number {
  const raw = env[name];
  if (raw === undefined || raw.trim() === '') {
    return fallback;
  }
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`${name} deve ser um inteiro positivo, recebido "${raw}"`);
  }
  return value;
}

function positiveNumber(env: Env, name: string, fallback: number): number {
  const raw = env[name];
  if (raw === undefined || raw.trim() === '') {
    return fallback;
  }
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${name} deve ser um número positivo, recebido "${raw}"`);
  }
  return value;
}

function text(env: Env, name: string, fallback: string): string {
  const raw = env[name];
  return raw === undefined || raw.trim() === '' ? fallback : raw;
}

export function loadWorkerConfig(env: Env): WorkerConfig {
  return {
    port: positiveInt(env, 'PORT', 3012),
    rabbitmqUrl: text(env, 'RABBITMQ_URL', 'amqp://fiapx:fiapx@localhost:5672'),
    prefetch: positiveInt(env, 'WORKER_PREFETCH', 2),
    maxAttempts: positiveInt(env, 'WORKER_MAX_ATTEMPTS', 3),
    frameFps: positiveNumber(env, 'FRAME_FPS', 1),
    retryBackoffMs: positiveInt(env, 'WORKER_RETRY_BACKOFF_MS', 2000),
    tmpDir: text(env, 'WORKER_TMP_DIR', '/tmp/fiapx'),
    minio: {
      endPoint: text(env, 'MINIO_ENDPOINT', 'localhost'),
      port: positiveInt(env, 'MINIO_PORT', 9000),
      useSSL: text(env, 'MINIO_USE_SSL', 'false').toLowerCase() === 'true',
      accessKey: text(env, 'MINIO_ACCESS_KEY', 'fiapx'),
      secretKey: text(env, 'MINIO_SECRET_KEY', 'fiapx12345'),
      bucketVideos: text(env, 'MINIO_BUCKET_VIDEOS', 'fiapx-videos'),
      bucketZips: text(env, 'MINIO_BUCKET_ZIPS', 'fiapx-zips'),
    },
  };
}
