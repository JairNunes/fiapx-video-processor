import { declareTopology } from './topology';

describe('declareTopology', () => {
  it('declares exchanges, queues and bindings with the exact contract arguments', async () => {
    const channel = {
      assertExchange: jest.fn().mockResolvedValue({}),
      assertQueue: jest.fn().mockResolvedValue({}),
      bindQueue: jest.fn().mockResolvedValue({}),
    };

    await declareTopology(channel as never);

    expect(channel.assertExchange.mock.calls).toEqual([
      ['fiapx.events', 'topic', { durable: true }],
      ['fiapx.dlx', 'topic', { durable: true }],
    ]);
    expect(channel.assertQueue.mock.calls).toEqual([
      [
        'video.processing',
        {
          durable: true,
          arguments: {
            'x-dead-letter-exchange': 'fiapx.dlx',
            'x-dead-letter-routing-key': 'video.processing.dlq',
          },
        },
      ],
      ['video.processing.dlq', { durable: true }],
      ['video.status', { durable: true }],
      ['notification.video-failed', { durable: true }],
    ]);
    expect(channel.bindQueue.mock.calls).toEqual([
      ['video.processing', 'fiapx.events', 'video.uploaded'],
      ['video.processing.dlq', 'fiapx.dlx', 'video.processing.dlq'],
      ['video.status', 'fiapx.events', 'video.processing.started'],
      ['video.status', 'fiapx.events', 'video.processed'],
      ['video.status', 'fiapx.events', 'video.failed'],
      ['notification.video-failed', 'fiapx.events', 'video.failed'],
    ]);
  });
});
