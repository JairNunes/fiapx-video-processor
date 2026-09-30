import { VideoFailedEvent } from './notification';

export const VIDEO_FAILED_TYPE = 'video.failed';

export class InvalidMessageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidMessageError';
  }
}

const REQUIRED_FIELDS: Array<keyof VideoFailedEvent> = ['videoId', 'userId', 'userEmail', 'originalName', 'reason'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseVideoFailedMessage(raw: string): VideoFailedEvent {
  let envelope: unknown;
  try {
    envelope = JSON.parse(raw);
  } catch {
    throw new InvalidMessageError('conteúdo não é JSON válido');
  }
  if (!isRecord(envelope)) {
    throw new InvalidMessageError('envelope inválido');
  }
  if (envelope.type !== VIDEO_FAILED_TYPE) {
    throw new InvalidMessageError(`tipo desconhecido: ${String(envelope.type)}`);
  }
  const payload = envelope.payload;
  if (!isRecord(payload)) {
    throw new InvalidMessageError('payload ausente');
  }
  for (const field of REQUIRED_FIELDS) {
    const value = payload[field];
    if (typeof value !== 'string' || value.trim() === '') {
      throw new InvalidMessageError(`campo obrigatório ausente: ${field}`);
    }
  }
  return {
    videoId: payload.videoId as string,
    userId: payload.userId as string,
    userEmail: payload.userEmail as string,
    originalName: payload.originalName as string,
    reason: payload.reason as string,
  };
}
