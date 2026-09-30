import { statusesThatCanMoveTo } from '../../domain/video';
import { StatusEvent } from '../events';
import { Metrics } from '../ports/metrics';
import { VideoCache } from '../ports/video.cache';
import { StatusChange, VideoRepository } from '../ports/video.repository';

export type ApplyResult = 'applied' | 'ignored';

function toChange(event: StatusEvent): StatusChange {
  switch (event.type) {
    case 'video.processing.started':
      return { status: 'PROCESSING' };
    case 'video.processed':
      return { status: 'DONE', zipKey: event.payload.zipKey, frameCount: event.payload.frameCount };
    case 'video.failed':
      return { status: 'FAILED', errorMessage: event.payload.reason };
  }
}

export class ApplyStatusEventUseCase {
  constructor(
    private readonly repository: VideoRepository,
    private readonly cache: VideoCache,
    private readonly metrics: Metrics,
  ) {}

  async execute(event: StatusEvent): Promise<ApplyResult> {
    const change = toChange(event);
    const updated = await this.repository.changeStatus(
      event.payload.videoId,
      statusesThatCanMoveTo(change.status),
      change,
    );
    if (!updated) {
      return 'ignored';
    }
    await this.cache.invalidate(updated.userId);
    this.metrics.statusApplied(change.status);
    return 'applied';
  }
}
