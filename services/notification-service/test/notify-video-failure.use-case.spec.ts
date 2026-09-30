import { Mailer } from '../src/application/ports/mailer';
import { NotificationMetrics } from '../src/application/ports/notification.metrics';
import { NotificationRepository } from '../src/application/ports/notification.repository';
import { NotifyVideoFailureUseCase } from '../src/application/use-cases/notify-video-failure.use-case';
import { NotificationStatus } from '../src/domain/notification';
import { failedEvent } from './fixtures';

describe('NotifyVideoFailureUseCase', () => {
  let repository: jest.Mocked<NotificationRepository>;
  let mailer: jest.Mocked<Mailer>;
  let metrics: jest.Mocked<NotificationMetrics>;
  let useCase: NotifyVideoFailureUseCase;

  beforeEach(() => {
    repository = { existsByVideoId: jest.fn().mockResolvedValue(false), save: jest.fn().mockResolvedValue(undefined) };
    mailer = { send: jest.fn().mockResolvedValue(undefined) };
    metrics = { incrementSent: jest.fn(), incrementFailed: jest.fn() };
    useCase = new NotifyVideoFailureUseCase(repository, mailer, metrics);
  });

  it('envia o e-mail e grava SENT', async () => {
    await expect(useCase.execute(failedEvent)).resolves.toBe('SENT');

    expect(repository.existsByVideoId).toHaveBeenCalledWith(failedEvent.videoId);
    expect(mailer.send).toHaveBeenCalledWith(
      expect.objectContaining({ to: failedEvent.userEmail, subject: 'FIAP X — falha ao processar "aula-01.mp4"' }),
    );
    expect(repository.save).toHaveBeenCalledWith({
      videoId: failedEvent.videoId,
      userEmail: failedEvent.userEmail,
      channel: 'email',
      status: NotificationStatus.SENT,
      error: null,
    });
    expect(metrics.incrementSent).toHaveBeenCalledTimes(1);
    expect(metrics.incrementFailed).not.toHaveBeenCalled();
  });

  it('não reenvia quando o vídeo já foi notificado', async () => {
    repository.existsByVideoId.mockResolvedValue(true);

    await expect(useCase.execute(failedEvent)).resolves.toBe('DUPLICATE');

    expect(mailer.send).not.toHaveBeenCalled();
    expect(repository.save).not.toHaveBeenCalled();
    expect(metrics.incrementSent).not.toHaveBeenCalled();
  });

  it('grava FAILED com o erro quando o SMTP falha', async () => {
    mailer.send.mockRejectedValue(new Error('ECONNREFUSED mailhog:1025'));

    await expect(useCase.execute(failedEvent)).resolves.toBe('FAILED');

    expect(repository.save).toHaveBeenCalledWith(
      expect.objectContaining({ status: NotificationStatus.FAILED, error: 'ECONNREFUSED mailhog:1025' }),
    );
    expect(metrics.incrementFailed).toHaveBeenCalledTimes(1);
    expect(metrics.incrementSent).not.toHaveBeenCalled();
  });

  it('converte erro não-Error em texto', async () => {
    mailer.send.mockRejectedValue('timeout');

    await useCase.execute(failedEvent);

    expect(repository.save).toHaveBeenCalledWith(expect.objectContaining({ error: 'timeout' }));
  });

  it('propaga falha do repositório para o consumer decidir', async () => {
    repository.existsByVideoId.mockRejectedValue(new Error('db down'));

    await expect(useCase.execute(failedEvent)).rejects.toThrow('db down');
    expect(mailer.send).not.toHaveBeenCalled();
  });
});
