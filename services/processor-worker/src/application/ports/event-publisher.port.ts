import { EventPayloads, EventType } from '../../domain/events';

export interface EventPublisherPort {
  publish<T extends EventType>(type: T, payload: EventPayloads[T]): Promise<void>;
}
