import { Notification } from '../../domain/notification';

export const NOTIFICATION_REPOSITORY = Symbol('NOTIFICATION_REPOSITORY');

export interface NotificationRepository {
  existsByVideoId(videoId: string): Promise<boolean>;
  save(notification: Notification): Promise<void>;
}
