import { Video, VideoStatus } from '../../domain/video';

export interface NewVideo {
  id: string;
  userId: string;
  userEmail: string;
  originalName: string;
  storageKey: string;
}

export interface StatusChange {
  status: VideoStatus;
  zipKey?: string;
  frameCount?: number;
  errorMessage?: string;
}

export interface VideoRepository {
  insertPending(video: NewVideo): Promise<Video>;
  findById(id: string): Promise<Video | null>;
  listByUser(userId: string): Promise<Video[]>;
  changeStatus(id: string, allowedFrom: VideoStatus[], change: StatusChange): Promise<Video | null>;
}
