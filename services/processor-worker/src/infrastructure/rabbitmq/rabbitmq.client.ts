import type { Channel, ChannelModel, ConfirmChannel, ConsumeMessage } from 'amqplib';
import { retryWithBackoff } from '../retry';
import { declareTopology } from './topology';
import { describeError } from '../../shared/describe-error';

export type AmqpConnect = (url: string) => Promise<ChannelModel>;

export interface RabbitMqClientOptions {
  url: string;
  prefetch: number;
  connectAttempts: number;
  initialDelayMs: number;
  maxDelayMs: number;
  sleep: (ms: number) => Promise<void>;
  log: (message: string) => void;
  onConnectionLost: (error?: unknown) => void;
}

export type MessageHandler = (message: ConsumeMessage, channel: Channel) => Promise<void>;

export class RabbitMqClient {
  private connection?: ChannelModel;
  private consumeChannel?: Channel;
  private confirmChannel?: ConfirmChannel;
  private closing = false;

  constructor(
    private readonly connectFn: AmqpConnect,
    private readonly options: RabbitMqClientOptions,
  ) {}

  async connect(): Promise<void> {
    const connection = await retryWithBackoff(() => this.connectFn(this.options.url), {
      attempts: this.options.connectAttempts,
      initialDelayMs: this.options.initialDelayMs,
      maxDelayMs: this.options.maxDelayMs,
      sleep: this.options.sleep,
      onRetry: (attempt, error, delay) =>
        this.options.log(`RabbitMQ indisponível (tentativa ${attempt}): ${describeError(error)}; nova tentativa em ${delay}ms`),
    });
    this.connection = connection;
    connection.on('error', (error: unknown) => this.options.log(`erro na conexão RabbitMQ: ${describeError(error)}`));
    connection.on('close', (error?: unknown) => {
      if (!this.closing) {
        this.options.onConnectionLost(error);
      }
    });

    this.confirmChannel = await connection.createConfirmChannel();
    await declareTopology(this.confirmChannel);
    this.consumeChannel = await connection.createChannel();
    await this.consumeChannel.prefetch(this.options.prefetch);
  }

  getConfirmChannel(): ConfirmChannel {
    if (!this.confirmChannel) {
      throw new Error('RabbitMQ não conectado');
    }
    return this.confirmChannel;
  }

  async consume(queue: string, handler: MessageHandler): Promise<void> {
    const channel = this.consumeChannel;
    if (!channel) {
      throw new Error('RabbitMQ não conectado');
    }
    await channel.consume(
      queue,
      (message) => {
        if (message) {
          handler(message, channel).catch((error: unknown) =>
            this.options.log(`erro não tratado no consumidor: ${describeError(error)}`),
          );
        }
      },
      { noAck: false },
    );
  }

  async close(): Promise<void> {
    this.closing = true;
    if (this.connection) {
      await this.connection.close().catch(() => undefined);
    }
    this.connection = undefined;
    this.consumeChannel = undefined;
    this.confirmChannel = undefined;
  }
}
