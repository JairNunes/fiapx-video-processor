import { Video, VideoStatus } from '../../domain/video';

export interface VideoRow {
  id: string;
  user_id: string;
  user_email: string;
  original_name: string;
  storage_key: string;
  status: string;
  zip_key: string | null;
  frame_count: number | null;
  error_message: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

export function mapVideoRow(row: VideoRow): Video {
  return {
    id: row.id,
    userId: row.user_id,
    userEmail: row.user_email,
    originalName: row.original_name,
    storageKey: row.storage_key,
    status: row.status as VideoStatus,
    zipKey: row.zip_key,
    frameCount: row.frame_count === null ? null : Number(row.frame_count),
    errorMessage: row.error_message,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  };
}
