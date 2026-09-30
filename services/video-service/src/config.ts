export interface AppConfig {
  port: number;
  databaseUrl: string;
  jwtSecret: string;
  rabbitmqUrl: string;
  redisUrl: string;
  minio: {
    endPoint: string;
    port: number;
    useSSL: boolean;
    accessKey: string;
    secretKey: string;
  };
  buckets: {
    videos: string;
    zips: string;
  };
  maxUploadMb: number;
  uploadDir: string;
  statusPrefetch: number;
}

function toNumber(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return value !== undefined && value !== '' && Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  return {
    port: toNumber(env.PORT, 3011),
    databaseUrl: env.DATABASE_URL ?? 'postgres://fiapx:fiapx@localhost:5432/video_db',
    jwtSecret: env.JWT_SECRET ?? 'fiapx-dev-secret',
    rabbitmqUrl: env.RABBITMQ_URL ?? 'amqp://fiapx:fiapx@localhost:5672',
    redisUrl: env.REDIS_URL ?? 'redis://localhost:6379',
    minio: {
      endPoint: env.MINIO_ENDPOINT ?? 'localhost',
      port: toNumber(env.MINIO_PORT, 9000),
      useSSL: env.MINIO_USE_SSL === 'true',
      accessKey: env.MINIO_ACCESS_KEY ?? 'fiapx',
      secretKey: env.MINIO_SECRET_KEY ?? 'fiapx12345',
    },
    buckets: {
      videos: env.MINIO_BUCKET_VIDEOS ?? 'fiapx-videos',
      zips: env.MINIO_BUCKET_ZIPS ?? 'fiapx-zips',
    },
    maxUploadMb: toNumber(env.MAX_UPLOAD_MB, 500),
    uploadDir: env.UPLOAD_TMP_DIR ?? '/tmp/fiapx-uploads',
    statusPrefetch: toNumber(env.STATUS_PREFETCH, 10),
  };
}
