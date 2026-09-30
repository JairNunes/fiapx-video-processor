import { Counter, Gauge, Histogram, Registry, collectDefaultMetrics } from 'prom-client';
import { MetricsPort } from '../../application/ports/metrics.port';

export class PrometheusMetrics implements MetricsPort {
  readonly registry = new Registry();
  private readonly processed: Counter;
  private readonly failed: Counter;
  private readonly retries: Counter;
  private readonly duration: Histogram;
  private readonly inProgress: Gauge;

  constructor(collectDefaults = true) {
    if (collectDefaults) {
      collectDefaultMetrics({ register: this.registry, prefix: 'fiapx_worker_' });
    }
    this.processed = new Counter({
      name: 'fiapx_worker_videos_processed_total',
      help: 'Vídeos processados com sucesso',
      registers: [this.registry],
    });
    this.failed = new Counter({
      name: 'fiapx_worker_videos_failed_total',
      help: 'Vídeos que falharam após esgotar as tentativas',
      registers: [this.registry],
    });
    this.retries = new Counter({
      name: 'fiapx_worker_retries_total',
      help: 'Reprocessamentos agendados',
      registers: [this.registry],
    });
    this.duration = new Histogram({
      name: 'fiapx_worker_processing_seconds',
      help: 'Duração de cada tentativa de processamento',
      buckets: [0.5, 1, 2, 5, 10, 30, 60, 120, 300, 600],
      registers: [this.registry],
    });
    this.inProgress = new Gauge({
      name: 'fiapx_worker_in_progress',
      help: 'Vídeos em processamento nesta réplica',
      registers: [this.registry],
    });
  }

  processingStarted(): () => void {
    this.inProgress.inc();
    const stop = this.duration.startTimer();
    let done = false;
    return () => {
      if (done) {
        return;
      }
      done = true;
      stop();
      this.inProgress.dec();
    };
  }

  videoProcessed(): void {
    this.processed.inc();
  }

  videoFailed(): void {
    this.failed.inc();
  }

  retryScheduled(): void {
    this.retries.inc();
  }

  get contentType(): string {
    return this.registry.contentType;
  }

  render(): Promise<string> {
    return this.registry.metrics();
  }
}
