export const EVENT_TYPES = {
  uploaded: 'video.uploaded',
  processingStarted: 'video.processing.started',
  processed: 'video.processed',
  failed: 'video.failed',
} as const;

export type EventType = (typeof EVENT_TYPES)[keyof typeof EVENT_TYPES];

export interface Envelope<T> {
  messageId: string;
  type: EventType;
  occurredAt: string;
  payload: T;
}

export interface VideoUploadedPayload {
  videoId: string;
  userId: string;
  userEmail: string;
  originalName: string;
  storageKey: string;
  attempt: number;
}

export interface ProcessingStartedPayload {
  videoId: string;
  userId: string;
}

export interface ProcessedPayload {
  videoId: string;
  userId: string;
  zipKey: string;
  frameCount: number;
}

export interface FailedPayload {
  videoId: string;
  userId: string;
  userEmail: string;
  originalName: string;
  reason: string;
}

export type StatusEvent =
  | Envelope<ProcessingStartedPayload> & { type: 'video.processing.started' }
  | Envelope<ProcessedPayload> & { type: 'video.processed' }
  | Envelope<FailedPayload> & { type: 'video.failed' };

export function buildEnvelope<T>(type: EventType, payload: T, messageId: string, now: Date): Envelope<T> {
  return { messageId, type, occurredAt: now.toISOString(), payload };
}
