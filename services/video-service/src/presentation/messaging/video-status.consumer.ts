import { Inject, Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { MessageDecision, MessageSubscriber } from '../../application/ports/message.subscriber';
import { APP_CONFIG, MESSAGE_SUBSCRIBER } from '../../application/ports/tokens';
import { ApplyStatusEventUseCase } from '../../application/use-cases/apply-status-event.use-case';
import { AppConfig } from '../../config';
import { defaultSleep } from '../../infrastructure/messaging/retry';
import { parseStatusEvent } from './status-event.parser';

export const VIDEO_STATUS_QUEUE = 'video.status';

@Injectable()
export class VideoStatusConsumer implements OnApplicationBootstrap {
  private readonly logger = new Logger(VideoStatusConsumer.name);
  requeueDelayMs = 1000;

  constructor(
    private readonly applyStatus: ApplyStatusEventUseCase,
    @Inject(MESSAGE_SUBSCRIBER) private readonly subscriber: MessageSubscriber,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.subscriber.subscribe(VIDEO_STATUS_QUEUE, this.config.statusPrefetch, (content) => this.handle(content));
  }

  async handle(content: Buffer): Promise<MessageDecision> {
    const event = parseStatusEvent(content);
    if (!event) {
      this.logger.warn('Mensagem de status inválida descartada');
      return 'nack';
    }
    try {
      const result = await this.applyStatus.execute(event);
      this.logger.log(`${event.type} para ${event.payload.videoId}: ${result}`);
      return 'ack';
    } catch (error) {
      this.logger.error(`Falha ao aplicar ${event.type} para ${event.payload.videoId}: ${String(error)}`);
      await defaultSleep(this.requeueDelayMs);
      return 'requeue';
    }
  }
}
