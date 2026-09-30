import { Injectable } from '@nestjs/common';
import { collectDefaultMetrics, Counter, Registry } from 'prom-client';
import { Metrics } from '../../application/ports/metrics';
import { VideoStatus } from '../../domain/video';

export const DEFAULT_METRICS_PREFIX = 'fiapx_video_';

@Injectable()
export class PromMetrics implements Metrics {
  readonly registry = new Registry();
  private readonly uploaded: Counter;
  private readonly statusTotal: Counter<'status'>;

  constructor() {
    collectDefaultMetrics({ register: this.registry, prefix: DEFAULT_METRICS_PREFIX });
    this.uploaded = new Counter({
      name: 'fiapx_videos_uploaded_total',
      help: 'Vídeos recebidos e enfileirados para processamento',
      registers: [this.registry],
    });
    this.statusTotal = new Counter({
      name: 'fiapx_videos_status_total',
      help: 'Transições de status aplicadas',
      labelNames: ['status'],
      registers: [this.registry],
    });
  }

  videoUploaded(): void {
    this.uploaded.inc();
  }

  statusApplied(status: VideoStatus): void {
    this.statusTotal.inc({ status });
  }

  contentType(): string {
    return this.registry.contentType;
  }

  render(): Promise<string> {
    return this.registry.metrics();
  }
}
