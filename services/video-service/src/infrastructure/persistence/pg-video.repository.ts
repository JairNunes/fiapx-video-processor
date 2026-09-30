import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common';
import { Pool } from 'pg';
import { NewVideo, StatusChange, VideoRepository } from '../../application/ports/video.repository';
import { Video, VideoStatus } from '../../domain/video';
import { PG_POOL } from './pg-pool.provider';
import { mapVideoRow, VideoRow } from './video.row-mapper';

const COLUMNS =
  'id, user_id, user_email, original_name, storage_key, status, zip_key, frame_count, error_message, created_at, updated_at';

@Injectable()
export class PgVideoRepository implements VideoRepository, OnModuleDestroy {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }

  async insertPending(video: NewVideo): Promise<Video> {
    const result = await this.pool.query<VideoRow>(
      `INSERT INTO videos (id, user_id, user_email, original_name, storage_key, status)
       VALUES ($1, $2, $3, $4, $5, 'PENDING')
       RETURNING ${COLUMNS}`,
      [video.id, video.userId, video.userEmail, video.originalName, video.storageKey],
    );
    return mapVideoRow(result.rows[0]);
  }

  async findById(id: string): Promise<Video | null> {
    const result = await this.pool.query<VideoRow>(`SELECT ${COLUMNS} FROM videos WHERE id = $1`, [id]);
    return result.rows[0] ? mapVideoRow(result.rows[0]) : null;
  }

  async listByUser(userId: string): Promise<Video[]> {
    const result = await this.pool.query<VideoRow>(
      `SELECT ${COLUMNS} FROM videos WHERE user_id = $1 ORDER BY created_at DESC`,
      [userId],
    );
    return result.rows.map(mapVideoRow);
  }

  async changeStatus(id: string, allowedFrom: VideoStatus[], change: StatusChange): Promise<Video | null> {
    const result = await this.pool.query<VideoRow>(
      `UPDATE videos
          SET status = $3,
              zip_key = COALESCE($4, zip_key),
              frame_count = COALESCE($5, frame_count),
              error_message = COALESCE($6, error_message),
              updated_at = now()
        WHERE id = $1 AND status = ANY($2::varchar[])
        RETURNING ${COLUMNS}`,
      [id, allowedFrom, change.status, change.zipKey ?? null, change.frameCount ?? null, change.errorMessage ?? null],
    );
    return result.rows[0] ? mapVideoRow(result.rows[0]) : null;
  }
}
