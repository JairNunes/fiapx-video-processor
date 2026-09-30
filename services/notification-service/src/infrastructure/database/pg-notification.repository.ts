import { Inject, Injectable } from '@nestjs/common';
import { NotificationRepository } from '../../application/ports/notification.repository';
import { Notification } from '../../domain/notification';
import { PG_POOL } from './pg.pool';

export interface Queryable {
  query(text: string, values?: unknown[]): Promise<{ rowCount: number | null; rows: unknown[] }>;
}

@Injectable()
export class PgNotificationRepository implements NotificationRepository {
  constructor(@Inject(PG_POOL) private readonly db: Queryable) {}

  async existsByVideoId(videoId: string): Promise<boolean> {
    const result = await this.db.query('SELECT 1 FROM notifications WHERE video_id = $1 LIMIT 1', [videoId]);
    return (result.rowCount ?? 0) > 0;
  }

  async save(notification: Notification): Promise<void> {
    await this.db.query(
      `INSERT INTO notifications (video_id, user_email, channel, status, error)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (video_id) DO NOTHING`,
      [notification.videoId, notification.userEmail, notification.channel, notification.status, notification.error],
    );
  }
}
