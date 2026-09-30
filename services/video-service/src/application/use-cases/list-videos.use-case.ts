import { toVideoDto, VideoDto } from '../../domain/video';
import { VideoCache } from '../ports/video.cache';
import { VideoRepository } from '../ports/video.repository';

export class ListVideosUseCase {
  constructor(
    private readonly repository: VideoRepository,
    private readonly cache: VideoCache,
  ) {}

  async execute(userId: string): Promise<VideoDto[]> {
    const cached = await this.cache.getList(userId);
    if (cached) {
      return cached;
    }
    const videos = (await this.repository.listByUser(userId)).map(toVideoDto);
    await this.cache.setList(userId, videos);
    return videos;
  }
}
