import { toVideoDto, Video, VideoDto } from '../../domain/video';
import { notFound } from '../errors';
import { VideoRepository } from '../ports/video.repository';

export async function findOwnedVideo(repository: VideoRepository, userId: string, videoId: string): Promise<Video> {
  const video = await repository.findById(videoId);
  if (!video || video.userId !== userId) {
    throw notFound('Vídeo não encontrado');
  }
  return video;
}

export class GetVideoUseCase {
  constructor(private readonly repository: VideoRepository) {}

  async execute(userId: string, videoId: string): Promise<VideoDto> {
    return toVideoDto(await findOwnedVideo(this.repository, userId, videoId));
  }
}
