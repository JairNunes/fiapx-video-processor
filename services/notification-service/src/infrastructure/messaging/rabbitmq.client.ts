import { Inject, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { Channel, ChannelModel, connect, ConsumeMessage } from 'amqplib';
import { APP_CONFIG, AppConfig } from '../../config';
import { VideoFailedConsumer } from '../../presentation/video-failed.consumer';
import { retryWithBackoff } from '../shared/retry';
import { assertTopology, NOTIFICATION_QUEUE } from './topology';

@Injectable()
export class RabbitMqClient implements OnModuleDestroy {
  private readonly logger = new Logger(RabbitMqClient.name);
  private connection?: ChannelModel;
  private channel?: Channel;
  private closing = false;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly consumer: VideoFailedConsumer,
  ) {}

  async start(): Promise<void> {
    this.connection = await retryWithBackoff(
      () => connect(this.config.rabbitmqUrl),
      { retries: 15, initialDelayMs: 1000, maxDelayMs: 15000 },
      (attempt, delayMs, error) =>
        this.logger.warn(`RabbitMQ indisponível (tentativa ${attempt}): ${String(error)}; nova tentativa em ${delayMs}ms`),
    );
    this.connection.on('error', (error) => this.logger.error(`erro na conexão RabbitMQ: ${String(error)}`));
    this.connection.on('close', () => this.onConnectionClosed());

    this.channel = await this.connection.createChannel();
    await assertTopology(this.channel);
    await this.channel.prefetch(this.config.prefetch);
    const channel = this.channel;
    await channel.consume(
      NOTIFICATION_QUEUE,
      (message: ConsumeMessage | null) => {
        if (message) {
          void this.consumer.handle(message, channel);
        }
      },
      { noAck: false },
    );
    this.logger.log(`consumindo ${NOTIFICATION_QUEUE} com prefetch ${this.config.prefetch}`);
  }

  private onConnectionClosed(): void {
    if (this.closing) {
      return;
    }
    this.logger.warn('conexão RabbitMQ fechada; reconectando');
    this.start().catch((error) => {
      this.logger.error(`não foi possível reconectar ao RabbitMQ: ${String(error)}`);
      process.exit(1);
    });
  }

  async onModuleDestroy(): Promise<void> {
    this.closing = true;
    await this.channel?.close().catch(() => undefined);
    await this.connection?.close().catch(() => undefined);
  }
}
