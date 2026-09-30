import { NoFramesExtractedError } from '../domain/errors';
import { EventTypes, VideoUploadedPayload } from '../domain/events';
import { zipKeyFor } from '../domain/zip-key';
import { describeError } from '../shared/describe-error';
import { ArchiverPort } from './ports/archiver.port';
import { EventPublisherPort } from './ports/event-publisher.port';
import { FrameExtractorPort } from './ports/frame-extractor.port';
import { MetricsPort } from './ports/metrics.port';
import { SleeperPort } from './ports/sleeper.port';
import { StoragePort } from './ports/storage.port';
import { WorkspacePort } from './ports/workspace.port';

export interface ProcessVideoSettings {
  maxAttempts: number;
  frameFps: number;
  retryBackoffMs: number;
}

export type ProcessOutcome =
  | { status: 'processed'; zipKey: string; frameCount: number }
  | { status: 'retried'; nextAttempt: number; reason: string }
  | { status: 'failed'; reason: string };

const MAX_REASON_LENGTH = 1000;

export class ProcessVideoUseCase {
  constructor(
    private readonly storage: StoragePort,
    private readonly frameExtractor: FrameExtractorPort,
    private readonly archiver: ArchiverPort,
    private readonly publisher: EventPublisherPort,
    private readonly workspace: WorkspacePort,
    private readonly sleeper: SleeperPort,
    private readonly metrics: MetricsPort,
    private readonly settings: ProcessVideoSettings,
  ) {}

  async execute(input: VideoUploadedPayload): Promise<ProcessOutcome> {
    await this.publisher.publish(EventTypes.VideoProcessingStarted, {
      videoId: input.videoId,
      userId: input.userId,
    });

    const finish = this.metrics.processingStarted();
    let result: { zipKey: string; frameCount: number };
    try {
      result = await this.process(input);
    } catch (error) {
      finish();
      return this.handleFailure(input, toReason(error));
    }
    finish();

    await this.publisher.publish(EventTypes.VideoProcessed, {
      videoId: input.videoId,
      userId: input.userId,
      zipKey: result.zipKey,
      frameCount: result.frameCount,
    });
    this.metrics.videoProcessed();
    return { status: 'processed', ...result };
  }

  private async process(input: VideoUploadedPayload): Promise<{ zipKey: string; frameCount: number }> {
    const paths = await this.workspace.prepare(input.videoId, input.originalName);
    try {
      await this.storage.downloadVideo(input.storageKey, paths.videoFile);
      const frames = await this.frameExtractor.extract(paths.videoFile, paths.framesDir, this.settings.frameFps);
      if (frames.length === 0) {
        throw new NoFramesExtractedError();
      }
      await this.archiver.zip(frames, paths.zipFile);
      const zipKey = zipKeyFor(input.userId, input.videoId);
      await this.storage.uploadZip(zipKey, paths.zipFile);
      return { zipKey, frameCount: frames.length };
    } finally {
      await this.workspace.cleanup(paths);
    }
  }

  private async handleFailure(input: VideoUploadedPayload, reason: string): Promise<ProcessOutcome> {
    if (input.attempt < this.settings.maxAttempts) {
      const nextAttempt = input.attempt + 1;
      await this.sleeper.sleep(input.attempt * this.settings.retryBackoffMs);
      await this.publisher.publish(EventTypes.VideoUploaded, { ...input, attempt: nextAttempt });
      this.metrics.retryScheduled();
      return { status: 'retried', nextAttempt, reason };
    }
    await this.publisher.publish(EventTypes.VideoFailed, {
      videoId: input.videoId,
      userId: input.userId,
      userEmail: input.userEmail,
      originalName: input.originalName,
      reason,
    });
    this.metrics.videoFailed();
    return { status: 'failed', reason };
  }
}

function toReason(error: unknown): string {
  const message = describeError(error);
  return message.length > MAX_REASON_LENGTH ? message.slice(0, MAX_REASON_LENGTH) : message;
}
