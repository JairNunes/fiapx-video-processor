import { VideoDto } from '../../domain/video';

export interface VideoCache {
  getList(userId: string): Promise<VideoDto[] | null>;
  setList(userId: string, videos: VideoDto[]): Promise<void>;
  invalidate(userId: string): Promise<void>;
}
