import { Injectable } from '@nestjs/common';
import { collectDefaultMetrics, Counter, Registry } from 'prom-client';
import { NotificationMetrics } from '../../application/ports/notification.metrics';

@Injectable()
export class PrometheusMetrics implements NotificationMetrics {
  readonly registry = new Registry();
  private readonly sent: Counter;
  private readonly failed: Counter;

  constructor() {
    collectDefaultMetrics({ register: this.registry, prefix: 'fiapx_notification_' });
    this.sent = new Counter({
      name: 'fiapx_notifications_sent_total',
      help: 'E-mails de falha enviados com sucesso',
      registers: [this.registry],
    });
    this.failed = new Counter({
      name: 'fiapx_notifications_failed_total',
      help: 'E-mails de falha que não puderam ser enviados',
      registers: [this.registry],
    });
  }

  incrementSent(): void {
    this.sent.inc();
  }

  incrementFailed(): void {
    this.failed.inc();
  }

  get contentType(): string {
    return this.registry.contentType;
  }

  render(): Promise<string> {
    return this.registry.metrics();
  }
}
