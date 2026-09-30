import { existsSync } from 'fs';
import { Readable } from 'stream';
import { Envelope } from '../../src/application/events';
import { EventPublisher } from '../../src/application/ports/event.publisher';
import { MessageHandler, MessageSubscriber } from '../../src/application/ports/message.subscriber';
import { Metrics } from '../../src/application/ports/metrics';
import { BucketKind, ObjectStorage } from '../../src/application/ports/object.storage';
import { Clock, IdGenerator } from '../../src/application/ports/system';
import { VideoCache } from '../../src/application/ports/video.cache';
import { NewVideo, StatusChange, VideoRepository } from '../../src/application/ports/video.repository';
import { Video, VideoDto, VideoStatus } from '../../src/domain/video';

export class InMemoryVideoRepository implements VideoRepository {
  readonly videos = new Map<string, Video>();
  private tick = 0;

  constructor(private readonly clock: Clock = new FixedClock()) {}

  async insertPending(video: NewVideo): Promise<Video> {
    const at = new Date(this.clock.now().getTime() + this.tick++ * 1000);
    const created: Video = {
      ...video,
      status: 'PENDING',
      zipKey: null,
      frameCount: null,
      errorMessage: null,
      createdAt: at,
      updatedAt: at,
    };
    this.videos.set(video.id, created);
    return { ...created };
  }

  async findById(id: string): Promise<Video | null> {
    const video = this.videos.get(id);
    return video ? { ...video } : null;
  }

  async listByUser(userId: string): Promise<Video[]> {
    return [...this.videos.values()]
      .filter((video) => video.userId === userId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .map((video) => ({ ...video }));
  }

  async changeStatus(id: string, allowedFrom: VideoStatus[], change: StatusChange): Promise<Video | null> {
    const video = this.videos.get(id);
    if (!video || !allowedFrom.includes(video.status)) {
      return null;
    }
    const updated: Video = {
      ...video,
      status: change.status,
      zipKey: change.zipKey ?? video.zipKey,
      frameCount: change.frameCount ?? video.frameCount,
      errorMessage: change.errorMessage ?? video.errorMessage,
      updatedAt: new Date(video.updatedAt.getTime() + 1000),
    };
    this.videos.set(id, updated);
    return { ...updated };
  }
}

export class InMemoryObjectStorage implements ObjectStorage {
  readonly objects = new Map<string, string>();

  async uploadFile(bucket: BucketKind, key: string, filePath: string): Promise<void> {
    if (!existsSync(filePath)) {
      throw new Error(`arquivo temporário inexistente: ${filePath}`);
    }
    this.objects.set(`${bucket}/${key}`, filePath);
  }

  async getObjectStream(bucket: BucketKind, key: string): Promise<Readable> {
    if (!this.objects.has(`${bucket}/${key}`)) {
      throw new Error('objeto inexistente');
    }
    return Readable.from([Buffer.from(`zip:${key}`)]);
  }

  put(bucket: BucketKind, key: string): void {
    this.objects.set(`${bucket}/${key}`, 'memory');
  }
}

export class FakeEventPublisher implements EventPublisher {
  readonly published: Envelope<unknown>[] = [];
  failWith: Error | null = null;

  async publish<T>(envelope: Envelope<T>): Promise<void> {
    if (this.failWith) {
      throw this.failWith;
    }
    this.published.push(envelope as Envelope<unknown>);
  }
}

export class InMemoryVideoCache implements VideoCache {
  readonly store = new Map<string, VideoDto[]>();
  readonly invalidations: string[] = [];

  async getList(userId: string): Promise<VideoDto[] | null> {
    return this.store.get(userId) ?? null;
  }

  async setList(userId: string, videos: VideoDto[]): Promise<void> {
    this.store.set(userId, videos);
  }

  async invalidate(userId: string): Promise<void> {
    this.invalidations.push(userId);
    this.store.delete(userId);
  }
}

export class FakeMetrics implements Metrics {
  uploaded = 0;
  readonly statuses: VideoStatus[] = [];

  videoUploaded(): void {
    this.uploaded++;
  }

  statusApplied(status: VideoStatus): void {
    this.statuses.push(status);
  }
}

export class SequentialIds implements IdGenerator {
  private counter = 0;

  next(): string {
    this.counter++;
    return `00000000-0000-4000-8000-${String(this.counter).padStart(12, '0')}`;
  }
}

export class FixedClock implements Clock {
  constructor(private readonly at = new Date('2026-09-29T12:00:00.000Z')) {}

  now(): Date {
    return new Date(this.at);
  }
}

export class FakeSubscriber implements MessageSubscriber {
  readonly handlers = new Map<string, MessageHandler>();
  prefetch = 0;

  async subscribe(queue: string, prefetch: number, handler: MessageHandler): Promise<void> {
    this.prefetch = prefetch;
    this.handlers.set(queue, handler);
  }
}
