import { Controller, Get, Header } from '@nestjs/common';
import { PromMetrics } from '../../infrastructure/observability/prom-metrics';

@Controller()
export class HealthController {
  constructor(private readonly metrics: PromMetrics) {}

  @Get('health')
  health(): { status: string } {
    return { status: 'ok' };
  }

  @Get('metrics')
  @Header('Content-Type', 'text/plain; version=0.0.4; charset=utf-8')
  async scrape(): Promise<string> {
    return this.metrics.render();
  }
}
