import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Channel, ChannelModel, ConfirmChannel, connect, ConsumeMessage } from 'amqplib';
import { Envelope } from '../../application/events';
import { EventPublisher } from '../../application/ports/event.publisher';
import { APP_CONFIG } from '../../application/ports/tokens';
import { AppConfig } from '../../config';
import { MessageHandler, MessageSubscriber } from '../../application/ports/message.subscriber';
import { assertTopology, EVENTS_EXCHANGE, publishOptions } from './topology';
import { describeError, retryWithBackoff } from './retry';

interface Subscription {
  queue: string;
  prefetch: number;
  handler: MessageHandler;
}

@Injectable()
export class RabbitMqClient implements EventPublisher, MessageSubscriber, OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RabbitMqClient.name);
  private connection: ChannelModel | null = null;
  private publishChannel: ConfirmChannel | null = null;
  private consumeChannels: Channel[] = [];
  private readonly subscriptions: Subscription[] = [];
  private closing = false;
  private connecting: Promise<void> | null = null;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  async onModuleInit(): Promise<void> {
    await this.ensureConnected();
  }

  async onModuleDestroy(): Promise<void> {
    this.closing = true;
    await this.connection?.close().catch(() => undefined);
  }

  async publish<T>(envelope: Envelope<T>): Promise<void> {
    const channel = this.publishChannel;
    if (!channel) {
      throw new Error('RabbitMQ indisponível');
    }
    const content = Buffer.from(JSON.stringify(envelope));
    await new Promise<void>((resolve, reject) => {
      channel.publish(EVENTS_EXCHANGE, envelope.type, content, publishOptions(envelope.messageId), (error) =>
        error ? reject(error) : resolve(),
      );
    });
  }

  async subscribe(queue: string, prefetch: number, handler: MessageHandler): Promise<void> {
    const subscription = { queue, prefetch, handler };
    this.subscriptions.push(subscription);
    if (this.connection) {
      await this.startConsumer(this.connection, subscription);
    }
  }

  private ensureConnected(): Promise<void> {
    if (!this.connecting) {
      this.connecting = retryWithBackoff(() => this.connectOnce(), {
        baseDelayMs: 1000,
        maxDelayMs: 15000,
        onRetry: (attempt, error, delay) =>
          this.logger.warn(`RabbitMQ indisponível (tentativa ${attempt}): ${describeError(error)}. Nova tentativa em ${delay}ms`),
      }).finally(() => {
        this.connecting = null;
      });
    }
    return this.connecting;
  }

  private async connectOnce(): Promise<void> {
    const connection = await connect(this.config.rabbitmqUrl);
    try {
      const setup = await connection.createChannel();
      await assertTopology(setup);
      await setup.close();
      const publishChannel = await connection.createConfirmChannel();
      this.consumeChannels = [];
      for (const subscription of this.subscriptions) {
        await this.startConsumer(connection, subscription);
      }
      connection.on('error', (error) => this.logger.error(`Erro na conexão RabbitMQ: ${String(error)}`));
      connection.on('close', () => this.handleClose());
      this.connection = connection;
      this.publishChannel = publishChannel;
      this.logger.log('Conectado ao RabbitMQ e topologia declarada');
    } catch (error) {
      await connection.close().catch(() => undefined);
      throw error;
    }
  }

  private handleClose(): void {
    this.connection = null;
    this.publishChannel = null;
    this.consumeChannels = [];
    if (this.closing) {
      return;
    }
    this.logger.warn('Conexão RabbitMQ fechada, reconectando');
    void this.ensureConnected();
  }

  private async startConsumer(connection: ChannelModel, subscription: Subscription): Promise<void> {
    const channel = await connection.createChannel();
    await channel.prefetch(subscription.prefetch);
    await channel.consume(subscription.queue, (message) => {
      if (message) {
        void this.dispatch(channel, message, subscription.handler);
      }
    });
    this.consumeChannels.push(channel);
  }

  private async dispatch(channel: Channel, message: ConsumeMessage, handler: MessageHandler): Promise<void> {
    try {
      const decision = await handler(message.content);
      if (decision === 'ack') {
        channel.ack(message);
      } else if (decision === 'requeue') {
        channel.nack(message, false, true);
      } else {
        channel.nack(message, false, false);
      }
    } catch (error) {
      this.logger.error(`Falha ao confirmar mensagem: ${String(error)}`);
    }
  }
}
