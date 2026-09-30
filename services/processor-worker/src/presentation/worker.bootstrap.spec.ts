import type { ConsumeMessage } from 'amqplib';
import { WorkerBootstrap } from './worker.bootstrap';

function setup() {
  const broker = { connect: jest.fn().mockResolvedValue(undefined), consume: jest.fn(), close: jest.fn() };
  const storage = { ensureZipBucket: jest.fn().mockResolvedValue(undefined) };
  const consumer = { handle: jest.fn().mockResolvedValue(undefined) };
  const logger = { log: jest.fn(), warn: jest.fn(), error: jest.fn() };
  const sleep = jest.fn(async () => undefined);
  const bootstrap = new WorkerBootstrap(broker, storage, consumer, logger, {
    storageAttempts: 3,
    initialDelayMs: 5,
    maxDelayMs: 50,
    sleep,
  });
  return { broker, storage, consumer, logger, sleep, bootstrap };
}

describe('WorkerBootstrap', () => {
  it('ensures the zip bucket, connects and consumes video.processing', async () => {
    const ctx = setup();
    ctx.storage.ensureZipBucket.mockRejectedValueOnce(new Error('minio down')).mockRejectedValueOnce('still down');

    await ctx.bootstrap.start();

    expect(ctx.storage.ensureZipBucket).toHaveBeenCalledTimes(3);
    expect(ctx.sleep.mock.calls).toEqual([[5], [10]]);
    expect(ctx.logger.warn).toHaveBeenCalledWith(expect.stringContaining('minio down'));
    expect(ctx.logger.warn).toHaveBeenCalledWith(expect.stringContaining('still down'));
    expect(ctx.broker.connect).toHaveBeenCalled();
    expect(ctx.broker.consume).toHaveBeenCalledWith('video.processing', expect.any(Function));

    const handler = ctx.broker.consume.mock.calls[0][1];
    const message = {} as ConsumeMessage;
    const channel = { ack: jest.fn(), nack: jest.fn() };
    await handler(message, channel);
    expect(ctx.consumer.handle).toHaveBeenCalledWith(message, channel);
  });

  it('closes the broker on stop', async () => {
    const ctx = setup();
    await ctx.bootstrap.stop();
    expect(ctx.broker.close).toHaveBeenCalled();
  });
});
