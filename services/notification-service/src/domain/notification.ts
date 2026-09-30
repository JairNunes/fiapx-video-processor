export enum NotificationStatus {
  SENT = 'SENT',
  FAILED = 'FAILED',
}

export const EMAIL_CHANNEL = 'email';

export interface Notification {
  videoId: string;
  userEmail: string;
  channel: string;
  status: NotificationStatus;
  error: string | null;
}

export interface VideoFailedEvent {
  videoId: string;
  userId: string;
  userEmail: string;
  originalName: string;
  reason: string;
}
