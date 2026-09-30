import type { ConsumeMessage } from 'amqplib';
import { retryWithBackoff } from '../infrastructure/retry';
import { QUEUE_PROCESSING } from '../infrastructure/rabbitmq/topology';
import { describeError } from '../shared/describe-error';
import { WorkerLogger } from './logger';
import { Acknowledger } from './video-processing.consumer';

export interface BrokerClient {
  connect(): Promise<void>;
  consume(queue: string, handler: (message: ConsumeMessage, channel: Acknowledger) => Promise<void>): Promise<void>;
  close(): Promise<void>;
}

export interface BucketInitializer {
  ensureZipBucket(): Promise<void>;
}

export interface MessageConsumer {
  handle(message: ConsumeMessage, channel: Acknowledger): Promise<void>;
}

export interface WorkerBootstrapOptions {
  storageAttempts: number;
  initialDelayMs: number;
  maxDelayMs: number;
  sleep: (ms: number) => Promise<void>;
}

export class WorkerBootstrap {
  constructor(
    private readonly broker: BrokerClient,
    private readonly storage: BucketInitializer,
    private readonly consumer: MessageConsumer,
    private readonly logger: WorkerLogger,
    private readonly options: WorkerBootstrapOptions,
  ) {}

  async start(): Promise<void> {
    await retryWithBackoff(() => this.storage.ensureZipBucket(), {
      attempts: this.options.storageAttempts,
      initialDelayMs: this.options.initialDelayMs,
      maxDelayMs: this.options.maxDelayMs,
      sleep: this.options.sleep,
      onRetry: (attempt, error, delay) =>
        this.logger.warn(
          `MinIO indisponível (tentativa ${attempt}): ${describeError(error)}; nova tentativa em ${delay}ms`,
        ),
    });
    await this.broker.connect();
    await this.broker.consume(QUEUE_PROCESSING, (message, channel) => this.consumer.handle(message, channel));
    this.logger.log(`consumindo fila ${QUEUE_PROCESSING}`);
  }

  async stop(): Promise<void> {
    await this.broker.close();
  }
}
