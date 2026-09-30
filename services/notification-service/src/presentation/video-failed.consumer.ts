import { Inject, Injectable, Logger } from '@nestjs/common';
import { NotifyVideoFailureUseCase } from '../application/use-cases/notify-video-failure.use-case';
import { APP_CONFIG, AppConfig } from '../config';
import { InvalidMessageError, parseVideoFailedMessage } from '../domain/video-failed-message';
import { defaultSleep, Sleep } from '../infrastructure/shared/retry';

export interface IncomingMessage {
  content: Buffer;
}

export interface AckChannel<M extends IncomingMessage = IncomingMessage> {
  ack(message: M): void;
  nack(message: M, allUpTo?: boolean, requeue?: boolean): void;
}

export const CONSUMER_SLEEP = Symbol('CONSUMER_SLEEP');

@Injectable()
export class VideoFailedConsumer {
  private readonly logger = new Logger(VideoFailedConsumer.name);

  constructor(
    private readonly notifyVideoFailure: NotifyVideoFailureUseCase,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(CONSUMER_SLEEP) private readonly sleep: Sleep = defaultSleep,
  ) {}

  async handle<M extends IncomingMessage>(message: M, channel: AckChannel<M>): Promise<void> {
    let event;
    try {
      event = parseVideoFailedMessage(message.content.toString('utf8'));
    } catch (error) {
      const reason = error instanceof InvalidMessageError ? error.message : String(error);
      this.logger.warn(`mensagem descartada: ${reason}`);
      channel.nack(message, false, false);
      return;
    }

    try {
      await this.notifyVideoFailure.execute(event);
      channel.ack(message);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.error(`erro ao processar notificação do vídeo ${event.videoId}: ${reason}`);
      await this.sleep(this.config.nackRetryDelayMs);
      channel.nack(message, false, true);
    }
  }
}
