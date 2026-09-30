import { ApplyStatusEventUseCase } from '../../src/application/use-cases/apply-status-event.use-case';
import { AppConfig, loadConfig } from '../../src/config';
import { parseStatusEvent } from '../../src/presentation/messaging/status-event.parser';
import { VIDEO_STATUS_QUEUE, VideoStatusConsumer } from '../../src/presentation/messaging/video-status.consumer';
import { FakeSubscriber } from '../fakes/in-memory';

const buf = (value: unknown) => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value));

const envelope = (type: string, payload: Record<string, unknown>) => ({
  messageId: 'm',
  type,
  occurredAt: '2026-09-29T12:00:00.000Z',
  payload,
});

describe('parseStatusEvent', () => {
  it('aceita os três tipos de status', () => {
    expect(parseStatusEvent(buf(envelope('video.processing.started', { videoId: 'v', userId: 'u' })))).not.toBeNull();
    expect(
      parseStatusEvent(buf(envelope('video.processed', { videoId: 'v', userId: 'u', zipKey: 'u/v.zip', frameCount: 2 }))),
    ).not.toBeNull();
    expect(parseStatusEvent(buf(envelope('video.failed', { videoId: 'v', userId: 'u', reason: 'x' })))).not.toBeNull();
  });

  it.each([
    ['json inválido', '{nope'],
    ['não objeto', '42'],
    ['null', 'null'],
    ['tipo desconhecido', envelope('video.uploaded', { videoId: 'v' })],
    ['sem tipo', { payload: { videoId: 'v' } }],
    ['sem payload', { type: 'video.failed' }],
    ['sem videoId', envelope('video.processing.started', { userId: 'u' })],
    ['processed sem zipKey', envelope('video.processed', { videoId: 'v', frameCount: 1 })],
    ['processed sem frameCount', envelope('video.processed', { videoId: 'v', zipKey: 'k' })],
    ['failed sem reason', envelope('video.failed', { videoId: 'v' })],
  ])('rejeita %s', (_label, value) => {
    expect(parseStatusEvent(buf(value))).toBeNull();
  });
});

describe('VideoStatusConsumer', () => {
  const config: AppConfig = { ...loadConfig({}), statusPrefetch: 7 };

  function build(execute: jest.Mock) {
    const subscriber = new FakeSubscriber();
    const consumer = new VideoStatusConsumer({ execute } as unknown as ApplyStatusEventUseCase, subscriber, config);
    consumer.requeueDelayMs = 0;
    return { consumer, subscriber };
  }

  it('assina a fila video.status com prefetch', async () => {
    const execute = jest.fn().mockResolvedValue('applied');
    const { consumer, subscriber } = build(execute);

    await consumer.onApplicationBootstrap();
    const handler = subscriber.handlers.get(VIDEO_STATUS_QUEUE)!;

    expect(subscriber.prefetch).toBe(7);
    expect(await handler(buf(envelope('video.processing.started', { videoId: 'v', userId: 'u' })))).toBe('ack');
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it('descarta mensagem inválida com nack', async () => {
    const execute = jest.fn();
    const { consumer } = build(execute);
    expect(await consumer.handle(buf('lixo'))).toBe('nack');
    expect(execute).not.toHaveBeenCalled();
  });

  it('devolve para a fila quando o use case falha', async () => {
    const { consumer } = build(jest.fn().mockRejectedValue(new Error('db down')));
    expect(await consumer.handle(buf(envelope('video.failed', { videoId: 'v', reason: 'x' })))).toBe('requeue');
  });
});
