import { PrometheusMetrics } from '../src/infrastructure/metrics/prometheus.metrics';
import { HealthController } from '../src/presentation/health.controller';
import { MetricsController } from '../src/presentation/metrics.controller';

describe('HealthController', () => {
  it('responde status ok', () => {
    expect(new HealthController().check()).toEqual({ status: 'ok' });
  });
});

describe('MetricsController + PrometheusMetrics', () => {
  it('expõe métricas padrão e de negócio no formato Prometheus', async () => {
    const metrics = new PrometheusMetrics();
    metrics.incrementSent();
    metrics.incrementSent();
    metrics.incrementFailed();
    const response = { setHeader: jest.fn(), send: jest.fn() };

    await new MetricsController(metrics).scrape(response);

    expect(response.setHeader).toHaveBeenCalledWith('Content-Type', expect.stringContaining('text/plain'));
    const body: string = response.send.mock.calls[0][0];
    expect(body).toContain('fiapx_notifications_sent_total 2');
    expect(body).toContain('fiapx_notifications_failed_total 1');
    expect(body).toContain('fiapx_notification_process_cpu_user_seconds_total');
  });
});
