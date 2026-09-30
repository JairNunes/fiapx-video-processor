import { NotifyVideoFailureUseCase } from '../src/application/use-cases/notify-video-failure.use-case';
import { loadConfig } from '../src/config';
import { AckChannel, IncomingMessage, VideoFailedConsumer } from '../src/presentation/video-failed.consumer';
import { envelope, failedEvent } from './fixtures';

describe('VideoFailedConsumer', () => {
  let execute: jest.Mock;
  let sleep: jest.Mock;
  let channel: jest.Mocked<AckChannel>;
  let consumer: VideoFailedConsumer;
  const config = { ...loadConfig({}), nackRetryDelayMs: 1234 };
  const message = (content: string): IncomingMessage => ({ content: Buffer.from(content) });

  beforeEach(() => {
    execute = jest.fn().mockResolvedValue('SENT');
    sleep = jest.fn().mockResolvedValue(undefined);
    channel = { ack: jest.fn(), nack: jest.fn() };
    consumer = new VideoFailedConsumer({ execute } as unknown as NotifyVideoFailureUseCase, config, sleep);
  });

  it.each(['SENT', 'FAILED', 'DUPLICATE'])('dá ack quando o use case retorna %s', async (outcome) => {
    execute.mockResolvedValue(outcome);
    const msg = message(envelope());

    await consumer.handle(msg, channel);

    expect(execute).toHaveBeenCalledWith(failedEvent);
    expect(channel.ack).toHaveBeenCalledWith(msg);
    expect(channel.nack).not.toHaveBeenCalled();
  });

  it('descarta JSON inválido com nack sem requeue', async () => {
    const msg = message('not-json');

    await consumer.handle(msg, channel);

    expect(channel.nack).toHaveBeenCalledWith(msg, false, false);
    expect(channel.ack).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
  });

  it('descarta tipo desconhecido com nack sem requeue', async () => {
    const msg = message(envelope({ type: 'video.uploaded' }));

    await consumer.handle(msg, channel);

    expect(channel.nack).toHaveBeenCalledWith(msg, false, false);
  });

  it('devolve para a fila após espera quando a infraestrutura falha', async () => {
    execute.mockRejectedValue(new Error('db down'));
    const msg = message(envelope());

    await consumer.handle(msg, channel);

    expect(sleep).toHaveBeenCalledWith(1234);
    expect(channel.nack).toHaveBeenCalledWith(msg, false, true);
    expect(channel.ack).not.toHaveBeenCalled();
  });

  it('trata rejeição não-Error da infraestrutura', async () => {
    execute.mockRejectedValue('boom');
    const msg = message(envelope());

    await consumer.handle(msg, channel);

    expect(channel.nack).toHaveBeenCalledWith(msg, false, true);
  });

  it('usa o sleep padrão quando nenhum é injetado', async () => {
    const withDefault = new VideoFailedConsumer(
      { execute: jest.fn().mockRejectedValue(new Error('x')) } as unknown as NotifyVideoFailureUseCase,
      { ...config, nackRetryDelayMs: 0 },
    );
    const msg = message(envelope());

    await withDefault.handle(msg, channel);

    expect(channel.nack).toHaveBeenCalledWith(msg, false, true);
  });
});
