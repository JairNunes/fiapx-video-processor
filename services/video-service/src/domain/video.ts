import { extname, basename } from 'path';

export type VideoStatus = 'PENDING' | 'PROCESSING' | 'DONE' | 'FAILED';

export interface Video {
  id: string;
  userId: string;
  userEmail: string;
  originalName: string;
  storageKey: string;
  status: VideoStatus;
  zipKey: string | null;
  frameCount: number | null;
  errorMessage: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface VideoDto {
  id: string;
  originalName: string;
  status: VideoStatus;
  frameCount: number | null;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
  downloadUrl: string | null;
}

export const ALLOWED_VIDEO_EXTENSIONS = ['.mp4', '.avi', '.mov', '.mkv', '.webm'];

export const MAX_FILES_PER_UPLOAD = 10;

const STATUS_RANK: Record<VideoStatus, number> = {
  PENDING: 0,
  PROCESSING: 1,
  DONE: 2,
  FAILED: 2,
};

export function canTransition(from: VideoStatus, to: VideoStatus): boolean {
  return STATUS_RANK[to] > STATUS_RANK[from];
}

export function statusesThatCanMoveTo(to: VideoStatus): VideoStatus[] {
  return (Object.keys(STATUS_RANK) as VideoStatus[]).filter((from) => canTransition(from, to));
}

export function isAllowedVideoFile(fileName: string): boolean {
  return ALLOWED_VIDEO_EXTENSIONS.includes(extname(fileName).toLowerCase());
}

export function safeFileName(fileName: string): string {
  return basename(fileName.replace(/\\/g, '/'));
}

export function buildStorageKey(userId: string, videoId: string, originalName: string): string {
  return `${userId}/${videoId}/${safeFileName(originalName)}`;
}

export function buildZipKey(userId: string, videoId: string): string {
  return `${userId}/${videoId}.zip`;
}

export function zipDownloadName(originalName: string): string {
  const name = safeFileName(originalName);
  const ext = extname(name);
  return `frames_${ext ? name.slice(0, -ext.length) : name}.zip`;
}

export function toVideoDto(video: Video): VideoDto {
  return {
    id: video.id,
    originalName: video.originalName,
    status: video.status,
    frameCount: video.frameCount,
    errorMessage: video.errorMessage,
    createdAt: video.createdAt.toISOString(),
    updatedAt: video.updatedAt.toISOString(),
    downloadUrl: video.status === 'DONE' ? `/api/videos/${video.id}/download` : null,
  };
}
