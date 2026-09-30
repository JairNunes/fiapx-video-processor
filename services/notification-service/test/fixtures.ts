import { VideoFailedEvent } from '../src/domain/notification';

export const failedEvent: VideoFailedEvent = {
  videoId: '5c1f5f64-2b6f-4b44-9a5e-8a3c2c1e0b11',
  userId: '0f8fad5b-d9cb-469f-a165-70867728950e',
  userEmail: 'aluno@fiapx.local',
  originalName: 'aula-01.mp4',
  reason: 'ffmpeg não extraiu nenhum frame',
};

export function envelope(overrides: Record<string, unknown> = {}, payload: unknown = failedEvent): string {
  return JSON.stringify({
    messageId: 'a3bb189e-8bf9-3888-9912-ace4e6543002',
    type: 'video.failed',
    occurredAt: '2026-09-29T10:00:00.000Z',
    payload,
    ...overrides,
  });
}
