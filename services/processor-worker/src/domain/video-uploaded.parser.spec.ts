import { InvalidMessageError } from './errors';
import { parseVideoUploaded } from './video-uploaded.parser';

const validPayload = {
  videoId: 'v1',
  userId: 'u1',
  userEmail: 'a@b.com',
  originalName: 'clip.mp4',
  storageKey: 'u1/v1/clip.mp4',
  attempt: 2,
};

function encode(value: unknown): Buffer {
  return Buffer.from(typeof value === 'string' ? value : JSON.stringify(value));
}

describe('parseVideoUploaded', () => {
  it('parses a valid envelope', () => {
    const result = parseVideoUploaded(
      encode({ messageId: 'm', type: 'video.uploaded', occurredAt: new Date().toISOString(), payload: validPayload }),
    );
    expect(result).toEqual(validPayload);
  });

  it('defaults attempt to 1 when absent', () => {
    const { attempt: _ignored, ...withoutAttempt } = validPayload;
    const result = parseVideoUploaded(encode({ type: 'video.uploaded', payload: withoutAttempt }));
    expect(result.attempt).toBe(1);
  });

  it.each([
    ['invalid json', '{not json', 'JSON inválido'],
    ['non-object envelope', '[1,2]', 'envelope não é um objeto'],
    ['null envelope', 'null', 'envelope não é um objeto'],
    ['unknown type', { type: 'video.other', payload: validPayload }, 'tipo desconhecido: video.other'],
    ['missing payload', { type: 'video.uploaded' }, 'payload ausente'],
    ['empty videoId', { type: 'video.uploaded', payload: { ...validPayload, videoId: ' ' } }, 'campo inválido: videoId'],
    ['numeric storageKey', { type: 'video.uploaded', payload: { ...validPayload, storageKey: 1 } }, 'campo inválido: storageKey'],
    ['zero attempt', { type: 'video.uploaded', payload: { ...validPayload, attempt: 0 } }, 'campo inválido: attempt'],
    ['fractional attempt', { type: 'video.uploaded', payload: { ...validPayload, attempt: 1.5 } }, 'campo inválido: attempt'],
    ['string attempt', { type: 'video.uploaded', payload: { ...validPayload, attempt: '1' } }, 'campo inválido: attempt'],
  ])('rejects %s', (_label, input, message) => {
    expect(() => parseVideoUploaded(encode(input))).toThrow(new InvalidMessageError(message));
  });
});
