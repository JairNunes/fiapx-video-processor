import { AmqpEventPublisher } from './amqp-event-publisher';

type PublishCallback = (error: unknown) => void;

describe('AmqpEventPublisher', () => {
  const now = new Date('2026-09-29T12:00:00.000Z');

  function build(result: unknown) {
    const channel = {
      publish: jest.fn((_ex: string, _rk: string, _buf: Buffer, _opts: object, cb: PublishCallback) => {
        cb(result);
        return true;
      }),
    };
    const publisher = new AmqpEventPublisher(() => channel as never, () => 'msg-1', () => now);
    return { channel, publisher };
  }

  it('publishes a persistent JSON envelope to fiapx.events with the type as routing key', async () => {
    const { channel, publisher } = build(null);

    await publisher.publish('video.processed', { videoId: 'v1', userId: 'u1', zipKey: 'u1/v1.zip', frameCount: 3 });

    const [exchange, routingKey, body, options] = channel.publish.mock.calls[0];
    expect(exchange).toBe('fiapx.events');
    expect(routingKey).toBe('video.processed');
    expect(JSON.parse(body.toString())).toEqual({
      messageId: 'msg-1',
      type: 'video.processed',
      occurredAt: '2026-09-29T12:00:00.000Z',
      payload: { videoId: 'v1', userId: 'u1', zipKey: 'u1/v1.zip', frameCount: 3 },
    });
    expect(options).toEqual(
      expect.objectContaining({ persistent: true, contentType: 'application/json', messageId: 'msg-1' }),
    );
  });

  it('rejects when the broker nacks', async () => {
    const { publisher } = build(new Error('nacked'));
    await expect(publisher.publish('video.processing.started', { videoId: 'v1', userId: 'u1' })).rejects.toThrow('nacked');
  });

  it('wraps non-error nack reasons', async () => {
    const { publisher } = build('nope');
    await expect(publisher.publish('video.processing.started', { videoId: 'v1', userId: 'u1' })).rejects.toThrow('nope');
  });
});
