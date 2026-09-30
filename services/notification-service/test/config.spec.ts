import { loadConfig } from '../src/config';

describe('loadConfig', () => {
  it('lê as variáveis do contrato', () => {
    const config = loadConfig({
      PORT: '4000',
      DATABASE_URL: 'postgres://x/notification_db',
      RABBITMQ_URL: 'amqp://r',
      SMTP_HOST: 'mailhog',
      SMTP_PORT: '1025',
      SMTP_FROM: 'no-reply@fiapx.local',
      NACK_RETRY_DELAY_MS: '10',
    });

    expect(config).toEqual({
      port: 4000,
      databaseUrl: 'postgres://x/notification_db',
      rabbitmqUrl: 'amqp://r',
      smtpHost: 'mailhog',
      smtpPort: 1025,
      smtpFrom: 'no-reply@fiapx.local',
      prefetch: 10,
      nackRetryDelayMs: 10,
    });
  });

  it('aplica padrões quando ausentes ou inválidos', () => {
    const config = loadConfig({ PORT: 'abc' });

    expect(config.port).toBe(3013);
    expect(config.smtpPort).toBe(1025);
    expect(config.smtpFrom).toBe('no-reply@fiapx.local');
    expect(config.prefetch).toBe(10);
    expect(config.nackRetryDelayMs).toBe(5000);
  });

  it('usa process.env por padrão', () => {
    expect(loadConfig().prefetch).toBe(10);
  });
});
