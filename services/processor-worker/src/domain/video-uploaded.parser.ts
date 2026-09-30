import { InvalidMessageError } from './errors';
import { EventTypes, VideoUploadedPayload } from './events';

const REQUIRED_STRINGS = ['videoId', 'userId', 'userEmail', 'originalName', 'storageKey'] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseVideoUploaded(content: Buffer): VideoUploadedPayload {
  let raw: unknown;
  try {
    raw = JSON.parse(content.toString('utf8'));
  } catch {
    throw new InvalidMessageError('JSON inválido');
  }
  if (!isRecord(raw)) {
    throw new InvalidMessageError('envelope não é um objeto');
  }
  if (raw.type !== EventTypes.VideoUploaded) {
    throw new InvalidMessageError(`tipo desconhecido: ${String(raw.type)}`);
  }
  const payload = raw.payload;
  if (!isRecord(payload)) {
    throw new InvalidMessageError('payload ausente');
  }
  for (const field of REQUIRED_STRINGS) {
    const value = payload[field];
    if (typeof value !== 'string' || value.trim() === '') {
      throw new InvalidMessageError(`campo inválido: ${field}`);
    }
  }
  const attempt = payload.attempt ?? 1;
  if (typeof attempt !== 'number' || !Number.isInteger(attempt) || attempt < 1) {
    throw new InvalidMessageError('campo inválido: attempt');
  }
  return {
    videoId: payload.videoId as string,
    userId: payload.userId as string,
    userEmail: payload.userEmail as string,
    originalName: payload.originalName as string,
    storageKey: payload.storageKey as string,
    attempt,
  };
}
