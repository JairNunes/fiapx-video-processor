export interface AppConfig {
  port: number;
  databaseUrl: string;
  rabbitmqUrl: string;
  smtpHost: string;
  smtpPort: number;
  smtpFrom: string;
  prefetch: number;
  nackRetryDelayMs: number;
}

export const APP_CONFIG = Symbol('APP_CONFIG');

function toInt(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isNaN(parsed) ? fallback : parsed;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  return {
    port: toInt(env.PORT, 3013),
    databaseUrl: env.DATABASE_URL ?? 'postgres://fiapx:fiapx@localhost:5432/notification_db',
    rabbitmqUrl: env.RABBITMQ_URL ?? 'amqp://fiapx:fiapx@localhost:5672',
    smtpHost: env.SMTP_HOST ?? 'localhost',
    smtpPort: toInt(env.SMTP_PORT, 1025),
    smtpFrom: env.SMTP_FROM ?? 'no-reply@fiapx.local',
    prefetch: 10,
    nackRetryDelayMs: toInt(env.NACK_RETRY_DELAY_MS, 5000),
  };
}
