import { PrometheusAuthMetrics } from './prometheus-auth-metrics';

describe('PrometheusAuthMetrics', () => {
  it('expõe métricas de negócio e default com prefixo', async () => {
    const metrics = new PrometheusAuthMetrics();
    metrics.registration();
    metrics.login('success');
    metrics.login('failure');
    metrics.login('failure');

    const output = await metrics.render();

    expect(metrics.contentType()).toContain('text/plain');
    expect(output).toContain('fiapx_auth_registrations_total 1');
    expect(output).toContain('fiapx_auth_logins_total{result="success"} 1');
    expect(output).toContain('fiapx_auth_logins_total{result="failure"} 2');
    expect(output).toContain('fiapx_auth_process_cpu_seconds_total');
  });
});
