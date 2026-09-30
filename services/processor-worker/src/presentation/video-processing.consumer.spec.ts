import type { ConsumeMessage } from 'amqplib';
import { VideoProcessingConsumer } from './video-processing.consumer';

const payload = {
  videoId: 'v1',
  userId: 'u1',
  userEmail: 'a@b.com',
  originalName: 'clip.mp4',
  storageKey: 'u1/v1/clip.mp4',
  attempt: 1,
};

function message(content: string, messageId?: string): ConsumeMessage {
  return { content: Buffer.from(content), properties: { messageId }, fields: {} } as unknown as ConsumeMessage;
}

function setup() {
  const useCase = { execute: jest.fn() };
  const logger = { log: jest.fn(), warn: jest.fn(), error: jest.fn() };
  const channel = { ack: jest.fn(), nack: jest.fn() };
  const consumer = new VideoProcessingConsumer(useCase, logger);
  return { useCase, logger, channel, consumer };
}

const valid = JSON.stringify({ messageId: 'm1', type: 'video.uploaded', occurredAt: '', payload });

describe('VideoProcessingConsumer', () => {
  it('nacks without requeue when the message is invalid', async () => {
    const ctx = setup();
    const msg = message('not json', 'm1');

    await ctx.consumer.handle(msg, ctx.channel);

    expect(ctx.channel.nack).toHaveBeenCalledWith(msg, false, false);
    expect(ctx.channel.ack).not.toHaveBeenCalled();
    expect(ctx.useCase.execute).not.toHaveBeenCalled();
    expect(ctx.logger.warn).toHaveBeenCalledWith(expect.stringContaining('m1'));
  });

  it('logs a missing messageId on invalid messages', async () => {
    const ctx = setup();
    await ctx.consumer.handle(message(JSON.stringify({ type: 'other' })), ctx.channel);
    expect(ctx.logger.warn).toHaveBeenCalledWith(expect.stringContaining('sem messageId'));
  });

  it.each([
    [{ status: 'processed', zipKey: 'u1/v1.zip', frameCount: 3 }, 'log'],
    [{ status: 'retried', nextAttempt: 2, reason: 'x' }, 'warn'],
    [{ status: 'failed', reason: 'x' }, 'error'],
  ] as const)('acks after outcome %o', async (outcome, level) => {
    const ctx = setup();
    ctx.useCase.execute.mockResolvedValue(outcome);
    const msg = message(valid);

    await ctx.consumer.handle(msg, ctx.channel);

    expect(ctx.useCase.execute).toHaveBeenCalledWith(payload);
    expect(ctx.channel.ack).toHaveBeenCalledWith(msg);
    expect(ctx.channel.nack).not.toHaveBeenCalled();
    expect(ctx.logger[level]).toHaveBeenCalledWith(expect.stringContaining('videoId=v1'));
  });

  it('nacks without requeue when the use case throws', async () => {
    const ctx = setup();
    ctx.useCase.execute.mockRejectedValue('broker down');
    const msg = message(valid);

    await ctx.consumer.handle(msg, ctx.channel);

    expect(ctx.channel.nack).toHaveBeenCalledWith(msg, false, false);
    expect(ctx.logger.error).toHaveBeenCalledWith(expect.stringContaining('broker down'));
  });
});
