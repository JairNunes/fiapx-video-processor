import { Options } from 'amqplib';

export const EVENTS_EXCHANGE = 'fiapx.events';
export const DLX_EXCHANGE = 'fiapx.dlx';
export const STATUS_QUEUE = 'video.status';

export interface ExchangeSpec {
  name: string;
  type: 'topic';
  options: Options.AssertExchange;
}

export interface QueueSpec {
  name: string;
  options: Options.AssertQueue;
  bindings: { exchange: string; routingKey: string }[];
}

export const EXCHANGES: ExchangeSpec[] = [
  { name: EVENTS_EXCHANGE, type: 'topic', options: { durable: true } },
  { name: DLX_EXCHANGE, type: 'topic', options: { durable: true } },
];

export const QUEUES: QueueSpec[] = [
  {
    name: 'video.processing',
    options: {
      durable: true,
      arguments: {
        'x-dead-letter-exchange': DLX_EXCHANGE,
        'x-dead-letter-routing-key': 'video.processing.dlq',
      },
    },
    bindings: [{ exchange: EVENTS_EXCHANGE, routingKey: 'video.uploaded' }],
  },
  {
    name: 'video.processing.dlq',
    options: { durable: true },
    bindings: [{ exchange: DLX_EXCHANGE, routingKey: 'video.processing.dlq' }],
  },
  {
    name: STATUS_QUEUE,
    options: { durable: true },
    bindings: [
      { exchange: EVENTS_EXCHANGE, routingKey: 'video.processing.started' },
      { exchange: EVENTS_EXCHANGE, routingKey: 'video.processed' },
      { exchange: EVENTS_EXCHANGE, routingKey: 'video.failed' },
    ],
  },
  {
    name: 'notification.video-failed',
    options: { durable: true },
    bindings: [{ exchange: EVENTS_EXCHANGE, routingKey: 'video.failed' }],
  },
];

export interface TopologyChannel {
  assertExchange(name: string, type: string, options?: Options.AssertExchange): Promise<unknown>;
  assertQueue(name: string, options?: Options.AssertQueue): Promise<unknown>;
  bindQueue(queue: string, exchange: string, routingKey: string): Promise<unknown>;
}

export async function assertTopology(channel: TopologyChannel): Promise<void> {
  for (const exchange of EXCHANGES) {
    await channel.assertExchange(exchange.name, exchange.type, exchange.options);
  }
  for (const queue of QUEUES) {
    await channel.assertQueue(queue.name, queue.options);
    for (const binding of queue.bindings) {
      await channel.bindQueue(queue.name, binding.exchange, binding.routingKey);
    }
  }
}

export function publishOptions(messageId: string): Options.Publish {
  return { persistent: true, contentType: 'application/json', messageId };
}
