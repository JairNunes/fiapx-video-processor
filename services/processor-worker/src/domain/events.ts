export const EventTypes = {
  VideoUploaded: 'video.uploaded',
  VideoProcessingStarted: 'video.processing.started',
  VideoProcessed: 'video.processed',
  VideoFailed: 'video.failed',
} as const;

export type EventType = (typeof EventTypes)[keyof typeof EventTypes];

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

export interface VideoProcessingStartedPayload {
  videoId: string;
  userId: string;
}

export interface VideoProcessedPayload {
  videoId: string;
  userId: string;
  zipKey: string;
  frameCount: number;
}

export interface VideoFailedPayload {
  videoId: string;
  userId: string;
  userEmail: string;
  originalName: string;
  reason: string;
}

export interface EventPayloads {
  'video.uploaded': VideoUploadedPayload;
  'video.processing.started': VideoProcessingStartedPayload;
  'video.processed': VideoProcessedPayload;
  'video.failed': VideoFailedPayload;
}
