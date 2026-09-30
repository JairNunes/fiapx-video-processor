import { PrometheusMetrics } from './prometheus-metrics';

describe('PrometheusMetrics', () => {
  it('exposes the contract business metrics', async () => {
    const metrics = new PrometheusMetrics(false);
    const finish = metrics.processingStarted();
    let output = await metrics.render();
    expect(output).toContain('fiapx_worker_in_progress 1');

    finish();
    finish();
    metrics.videoProcessed();
    metrics.videoFailed();
    metrics.retryScheduled();
    metrics.retryScheduled();

    output = await metrics.render();
    expect(output).toContain('fiapx_worker_in_progress 0');
    expect(output).toContain('fiapx_worker_videos_processed_total 1');
    expect(output).toContain('fiapx_worker_videos_failed_total 1');
    expect(output).toContain('fiapx_worker_retries_total 2');
    expect(output).toContain('fiapx_worker_processing_seconds_count 1');
    expect(metrics.contentType).toContain('text/plain');
  });

  it('collects default metrics with the worker prefix', async () => {
    const metrics = new PrometheusMetrics();
    expect(await metrics.render()).toContain('fiapx_worker_process_cpu_user_seconds_total');
  });
});
