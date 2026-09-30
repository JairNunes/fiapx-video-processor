export type MessageDecision = 'ack' | 'nack' | 'requeue';

export type MessageHandler = (content: Buffer) => Promise<MessageDecision>;

export interface MessageSubscriber {
  subscribe(queue: string, prefetch: number, handler: MessageHandler): Promise<void>;
}
