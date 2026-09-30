import { Controller, Get, Res } from '@nestjs/common';
import { PrometheusMetrics } from '../infrastructure/metrics/prometheus.metrics';

export interface MetricsResponse {
  setHeader(name: string, value: string): void;
  send(body: string): void;
}

@Controller('metrics')
export class MetricsController {
  constructor(private readonly metrics: PrometheusMetrics) {}

  @Get()
  async scrape(@Res() response: MetricsResponse): Promise<void> {
    response.setHeader('Content-Type', this.metrics.contentType);
    response.send(await this.metrics.render());
  }
}
