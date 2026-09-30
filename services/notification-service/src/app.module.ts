import { Inject, Module, OnModuleDestroy } from '@nestjs/common';
import { Pool } from 'pg';
import { MAILER } from './application/ports/mailer';
import { NOTIFICATION_METRICS } from './application/ports/notification.metrics';
import { NOTIFICATION_REPOSITORY } from './application/ports/notification.repository';
import { NotifyVideoFailureUseCase } from './application/use-cases/notify-video-failure.use-case';
import { APP_CONFIG, AppConfig, loadConfig } from './config';
import { PgNotificationRepository } from './infrastructure/database/pg-notification.repository';
import { createPgPool, PG_POOL } from './infrastructure/database/pg.pool';
import { NodemailerMailer } from './infrastructure/mail/nodemailer.mailer';
import { RabbitMqClient } from './infrastructure/messaging/rabbitmq.client';
import { PrometheusMetrics } from './infrastructure/metrics/prometheus.metrics';
import { defaultSleep } from './infrastructure/shared/retry';
import { HealthController } from './presentation/health.controller';
import { MetricsController } from './presentation/metrics.controller';
import { CONSUMER_SLEEP, VideoFailedConsumer } from './presentation/video-failed.consumer';

@Module({
  controllers: [HealthController, MetricsController],
  providers: [
    { provide: APP_CONFIG, useFactory: () => loadConfig() },
    { provide: PG_POOL, useFactory: (config: AppConfig) => createPgPool(config.databaseUrl), inject: [APP_CONFIG] },
    { provide: CONSUMER_SLEEP, useValue: defaultSleep },
    PrometheusMetrics,
    { provide: NOTIFICATION_METRICS, useExisting: PrometheusMetrics },
    { provide: NOTIFICATION_REPOSITORY, useClass: PgNotificationRepository },
    { provide: MAILER, useClass: NodemailerMailer },
    NotifyVideoFailureUseCase,
    VideoFailedConsumer,
    RabbitMqClient,
  ],
})
export class AppModule implements OnModuleDestroy {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
