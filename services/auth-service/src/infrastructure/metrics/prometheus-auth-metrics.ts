import { Injectable } from '@nestjs/common';
import { collectDefaultMetrics, Counter, Registry } from 'prom-client';
import { AuthMetrics, LoginResult } from '../../application/ports/auth-metrics.port';

@Injectable()
export class PrometheusAuthMetrics implements AuthMetrics {
  readonly registry = new Registry();
  private readonly registrations: Counter;
  private readonly logins: Counter<'result'>;

  constructor() {
    collectDefaultMetrics({ register: this.registry, prefix: 'fiapx_auth_' });
    this.registrations = new Counter({
      name: 'fiapx_auth_registrations_total',
      help: 'Total de usuários registrados',
      registers: [this.registry],
    });
    this.logins = new Counter({
      name: 'fiapx_auth_logins_total',
      help: 'Total de tentativas de login por resultado',
      labelNames: ['result'],
      registers: [this.registry],
    });
  }

  registration(): void {
    this.registrations.inc();
  }

  login(result: LoginResult): void {
    this.logins.inc({ result });
  }

  contentType(): string {
    return this.registry.contentType;
  }

  render(): Promise<string> {
    return this.registry.metrics();
  }
}
