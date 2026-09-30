import type { ConfirmChannel } from 'amqplib';
import { EventPublisherPort } from '../../application/ports/event-publisher.port';
import { Envelope, EventPayloads, EventType } from '../../domain/events';
import { EXCHANGE_EVENTS } from './topology';

export class AmqpEventPublisher implements EventPublisherPort {
  constructor(
    private readonly channelProvider: () => ConfirmChannel,
    private readonly newId: () => string,
    private readonly now: () => Date,
  ) {}

  publish<T extends EventType>(type: T, payload: EventPayloads[T]): Promise<void> {
    const envelope: Envelope<EventPayloads[T]> = {
      messageId: this.newId(),
      type,
      occurredAt: this.now().toISOString(),
      payload,
    };
    const channel = this.channelProvider();
    return new Promise<void>((resolve, reject) => {
      channel.publish(
        EXCHANGE_EVENTS,
        type,
        Buffer.from(JSON.stringify(envelope)),
        {
          persistent: true,
          contentType: 'application/json',
          messageId: envelope.messageId,
          type,
          timestamp: Math.floor(Date.parse(envelope.occurredAt) / 1000),
        },
        (error: unknown) => (error ? reject(error instanceof Error ? error : new Error(String(error))) : resolve()),
      );
    });
  }
}
