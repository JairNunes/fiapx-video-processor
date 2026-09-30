export const EVENTS_EXCHANGE = 'fiapx.events';
export const DLX_EXCHANGE = 'fiapx.dlx';
export const VIDEO_PROCESSING_QUEUE = 'video.processing';
export const VIDEO_PROCESSING_DLQ = 'video.processing.dlq';
export const VIDEO_STATUS_QUEUE = 'video.status';
export const NOTIFICATION_QUEUE = 'notification.video-failed';

export interface TopologyChannel {
  assertExchange(exchange: string, type: string, options: { durable: boolean }): Promise<unknown>;
  assertQueue(queue: string, options: { durable: boolean; arguments?: Record<string, string> }): Promise<unknown>;
  bindQueue(queue: string, exchange: string, routingKey: string): Promise<unknown>;
}

export async function assertTopology(channel: TopologyChannel): Promise<void> {
  await channel.assertExchange(EVENTS_EXCHANGE, 'topic', { durable: true });
  await channel.assertExchange(DLX_EXCHANGE, 'topic', { durable: true });

  await channel.assertQueue(VIDEO_PROCESSING_QUEUE, {
    durable: true,
    arguments: {
      'x-dead-letter-exchange': DLX_EXCHANGE,
      'x-dead-letter-routing-key': VIDEO_PROCESSING_DLQ,
    },
  });
  await channel.bindQueue(VIDEO_PROCESSING_QUEUE, EVENTS_EXCHANGE, 'video.uploaded');

  await channel.assertQueue(VIDEO_PROCESSING_DLQ, { durable: true });
  await channel.bindQueue(VIDEO_PROCESSING_DLQ, DLX_EXCHANGE, VIDEO_PROCESSING_DLQ);

  await channel.assertQueue(VIDEO_STATUS_QUEUE, { durable: true });
  for (const routingKey of ['video.processing.started', 'video.processed', 'video.failed']) {
    await channel.bindQueue(VIDEO_STATUS_QUEUE, EVENTS_EXCHANGE, routingKey);
  }

  await channel.assertQueue(NOTIFICATION_QUEUE, { durable: true });
  await channel.bindQueue(NOTIFICATION_QUEUE, EVENTS_EXCHANGE, 'video.failed');
}
