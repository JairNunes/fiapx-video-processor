import type { ConsumeMessage } from 'amqplib';
import { ProcessVideoUseCase } from '../application/process-video.use-case';
import { parseVideoUploaded } from '../domain/video-uploaded.parser';
import { WorkerLogger } from './logger';
import { describeError } from '../shared/describe-error';

export interface Acknowledger {
  ack(message: ConsumeMessage): void;
  nack(message: ConsumeMessage, allUpTo?: boolean, requeue?: boolean): void;
}

export class VideoProcessingConsumer {
  constructor(
    private readonly useCase: Pick<ProcessVideoUseCase, 'execute'>,
    private readonly logger: WorkerLogger,
  ) {}

  async handle(message: ConsumeMessage, channel: Acknowledger): Promise<void> {
    let payload;
    try {
      payload = parseVideoUploaded(message.content);
    } catch (error) {
      this.logger.warn(`mensagem descartada para DLQ (${message.properties.messageId ?? 'sem messageId'}): ${describeError(error)}`);
      channel.nack(message, false, false);
      return;
    }

    const context = `videoId=${payload.videoId} attempt=${payload.attempt}`;
    try {
      const outcome = await this.useCase.execute(payload);
      if (outcome.status === 'processed') {
        this.logger.log(`vídeo processado ${context} frames=${outcome.frameCount} zipKey=${outcome.zipKey}`);
      } else if (outcome.status === 'retried') {
        this.logger.warn(`falha ${context}, reagendado para tentativa ${outcome.nextAttempt}: ${outcome.reason}`);
      } else {
        this.logger.error(`vídeo falhou definitivamente ${context}: ${outcome.reason}`);
      }
      channel.ack(message);
    } catch (error) {
      this.logger.error(`erro ao publicar eventos ${context}, mensagem enviada para DLQ: ${describeError(error)}`);
      channel.nack(message, false, false);
    }
  }
}
