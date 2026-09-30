import type { Channel } from 'amqplib';

export const EXCHANGE_EVENTS = 'fiapx.events';
export const EXCHANGE_DLX = 'fiapx.dlx';
export const QUEUE_PROCESSING = 'video.processing';
export const QUEUE_PROCESSING_DLQ = 'video.processing.dlq';
export const QUEUE_STATUS = 'video.status';
export const QUEUE_NOTIFICATION_FAILED = 'notification.video-failed';

type TopologyChannel = Pick<Channel, 'assertExchange' | 'assertQueue' | 'bindQueue'>;

export async function declareTopology(channel: TopologyChannel): Promise<void> {
  await channel.assertExchange(EXCHANGE_EVENTS, 'topic', { durable: true });
  await channel.assertExchange(EXCHANGE_DLX, 'topic', { durable: true });

  await channel.assertQueue(QUEUE_PROCESSING, {
    durable: true,
    arguments: {
      'x-dead-letter-exchange': EXCHANGE_DLX,
      'x-dead-letter-routing-key': QUEUE_PROCESSING_DLQ,
    },
  });
  await channel.bindQueue(QUEUE_PROCESSING, EXCHANGE_EVENTS, 'video.uploaded');

  await channel.assertQueue(QUEUE_PROCESSING_DLQ, { durable: true });
  await channel.bindQueue(QUEUE_PROCESSING_DLQ, EXCHANGE_DLX, QUEUE_PROCESSING_DLQ);

  await channel.assertQueue(QUEUE_STATUS, { durable: true });
  await channel.bindQueue(QUEUE_STATUS, EXCHANGE_EVENTS, 'video.processing.started');
  await channel.bindQueue(QUEUE_STATUS, EXCHANGE_EVENTS, 'video.processed');
  await channel.bindQueue(QUEUE_STATUS, EXCHANGE_EVENTS, 'video.failed');

  await channel.assertQueue(QUEUE_NOTIFICATION_FAILED, { durable: true });
  await channel.bindQueue(QUEUE_NOTIFICATION_FAILED, EXCHANGE_EVENTS, 'video.failed');
}
