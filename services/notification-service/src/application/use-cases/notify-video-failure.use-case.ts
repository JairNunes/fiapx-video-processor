import { Inject, Injectable, Logger } from '@nestjs/common';
import { buildFailureEmail } from '../../domain/failure-email';
import { EMAIL_CHANNEL, NotificationStatus, VideoFailedEvent } from '../../domain/notification';
import { MAILER, Mailer } from '../ports/mailer';
import { NOTIFICATION_METRICS, NotificationMetrics } from '../ports/notification.metrics';
import { NOTIFICATION_REPOSITORY, NotificationRepository } from '../ports/notification.repository';

export type NotifyOutcome = 'SENT' | 'FAILED' | 'DUPLICATE';

@Injectable()
export class NotifyVideoFailureUseCase {
  private readonly logger = new Logger(NotifyVideoFailureUseCase.name);

  constructor(
    @Inject(NOTIFICATION_REPOSITORY) private readonly repository: NotificationRepository,
    @Inject(MAILER) private readonly mailer: Mailer,
    @Inject(NOTIFICATION_METRICS) private readonly metrics: NotificationMetrics,
  ) {}

  async execute(event: VideoFailedEvent): Promise<NotifyOutcome> {
    if (await this.repository.existsByVideoId(event.videoId)) {
      this.logger.log(`notificação já registrada para o vídeo ${event.videoId}`);
      return 'DUPLICATE';
    }

    try {
      await this.mailer.send(buildFailureEmail(event));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.repository.save({
        videoId: event.videoId,
        userEmail: event.userEmail,
        channel: EMAIL_CHANNEL,
        status: NotificationStatus.FAILED,
        error: message,
      });
      this.metrics.incrementFailed();
      this.logger.error(`falha ao enviar e-mail do vídeo ${event.videoId}: ${message}`);
      return 'FAILED';
    }

    await this.repository.save({
      videoId: event.videoId,
      userEmail: event.userEmail,
      channel: EMAIL_CHANNEL,
      status: NotificationStatus.SENT,
      error: null,
    });
    this.metrics.incrementSent();
    this.logger.log(`e-mail de falha enviado para o vídeo ${event.videoId}`);
    return 'SENT';
  }
}
