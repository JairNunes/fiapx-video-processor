import { Readable } from 'stream';
import { buildZipKey, zipDownloadName } from '../../domain/video';
import { conflict } from '../errors';
import { ObjectStorage } from '../ports/object.storage';
import { VideoRepository } from '../ports/video.repository';
import { findOwnedVideo } from './get-video.use-case';

export interface VideoDownload {
  fileName: string;
  stream: Readable;
}

export class DownloadVideoUseCase {
  constructor(
    private readonly repository: VideoRepository,
    private readonly storage: ObjectStorage,
  ) {}

  async execute(userId: string, videoId: string): Promise<VideoDownload> {
    const video = await findOwnedVideo(this.repository, userId, videoId);
    if (video.status !== 'DONE') {
      throw conflict(`Vídeo ainda não está pronto (status ${video.status})`);
    }
    const stream = await this.storage.getObjectStream('zips', video.zipKey ?? buildZipKey(video.userId, video.id));
    return { fileName: zipDownloadName(video.originalName), stream };
  }
}
