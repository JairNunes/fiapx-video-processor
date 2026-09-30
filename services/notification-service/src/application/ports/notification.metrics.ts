export const NOTIFICATION_METRICS = Symbol('NOTIFICATION_METRICS');

export interface NotificationMetrics {
  incrementSent(): void;
  incrementFailed(): void;
}
