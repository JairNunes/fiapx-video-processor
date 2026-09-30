import { buildStorageKey, isAllowedVideoFile, MAX_FILES_PER_UPLOAD, safeFileName, VideoStatus } from '../../domain/video';
import { invalidInput, unavailable } from '../errors';
import { buildEnvelope, EVENT_TYPES, VideoUploadedPayload } from '../events';
import { EventPublisher } from '../ports/event.publisher';
import { Metrics } from '../ports/metrics';
import { ObjectStorage } from '../ports/object.storage';
import { Clock, IdGenerator } from '../ports/system';
import { VideoCache } from '../ports/video.cache';
import { VideoRepository } from '../ports/video.repository';

export interface UploadUser {
  id: string;
  email: string;
}

export interface UploadFile {
  path: string;
  originalName: string;
}

export interface UploadedVideo {
  id: string;
  originalName: string;
  status: VideoStatus;
}

export const PUBLISH_FAILED_MESSAGE = 'Falha ao enfileirar o vídeo para processamento';

export class UploadVideosUseCase {
  constructor(
    private readonly repository: VideoRepository,
    private readonly storage: ObjectStorage,
    private readonly publisher: EventPublisher,
    private readonly cache: VideoCache,
    private readonly metrics: Metrics,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  async execute(user: UploadUser, files: UploadFile[]): Promise<UploadedVideo[]> {
    this.validate(files);
    const uploaded: UploadedVideo[] = [];
    try {
      for (const file of files) {
        uploaded.push(await this.uploadOne(user, file));
      }
    } finally {
      await this.cache.invalidate(user.id);
    }
    return uploaded;
  }

  private validate(files: UploadFile[]): void {
    if (files.length === 0) {
      throw invalidInput('Envie ao menos um vídeo no campo "videos"');
    }
    if (files.length > MAX_FILES_PER_UPLOAD) {
      throw invalidInput(`Máximo de ${MAX_FILES_PER_UPLOAD} vídeos por envio`);
    }
    const invalid = files.find((file) => !isAllowedVideoFile(file.originalName));
    if (invalid) {
      throw invalidInput(`Formato não suportado: ${invalid.originalName}`);
    }
  }

  private async uploadOne(user: UploadUser, file: UploadFile): Promise<UploadedVideo> {
    const videoId = this.ids.next();
    const originalName = safeFileName(file.originalName);
    const storageKey = buildStorageKey(user.id, videoId, originalName);

    await this.storage.uploadFile('videos', storageKey, file.path);
    await this.repository.insertPending({
      id: videoId,
      userId: user.id,
      userEmail: user.email,
      originalName,
      storageKey,
    });

    const payload: VideoUploadedPayload = {
      videoId,
      userId: user.id,
      userEmail: user.email,
      originalName,
      storageKey,
      attempt: 1,
    };

    try {
      await this.publisher.publish(buildEnvelope(EVENT_TYPES.uploaded, payload, this.ids.next(), this.clock.now()));
    } catch {
      await this.repository.changeStatus(videoId, ['PENDING'], { status: 'FAILED', errorMessage: PUBLISH_FAILED_MESSAGE });
      this.metrics.statusApplied('FAILED');
      throw unavailable(PUBLISH_FAILED_MESSAGE);
    }

    this.metrics.videoUploaded();
    return { id: videoId, originalName, status: 'PENDING' };
  }
}
