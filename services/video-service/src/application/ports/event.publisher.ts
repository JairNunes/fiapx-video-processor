import { Envelope } from '../events';

export interface EventPublisher {
  publish<T>(envelope: Envelope<T>): Promise<void>;
}
