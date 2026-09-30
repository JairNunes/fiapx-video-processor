import { EVENT_TYPES, StatusEvent } from '../../application/events';

const STATUS_TYPES: string[] = [EVENT_TYPES.processingStarted, EVENT_TYPES.processed, EVENT_TYPES.failed];

const isString = (value: unknown): value is string => typeof value === 'string' && value.length > 0;

export function parseStatusEvent(content: Buffer): StatusEvent | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content.toString('utf8'));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') {
    return null;
  }
  const envelope = parsed as { type?: unknown; payload?: Record<string, unknown> };
  if (!isString(envelope.type) || !STATUS_TYPES.includes(envelope.type)) {
    return null;
  }
  const payload = envelope.payload;
  if (!payload || typeof payload !== 'object' || !isString(payload.videoId)) {
    return null;
  }
  if (envelope.type === EVENT_TYPES.processed && (!isString(payload.zipKey) || typeof payload.frameCount !== 'number')) {
    return null;
  }
  if (envelope.type === EVENT_TYPES.failed && typeof payload.reason !== 'string') {
    return null;
  }
  return parsed as StatusEvent;
}
