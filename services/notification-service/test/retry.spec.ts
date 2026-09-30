import { defaultSleep, retryWithBackoff } from '../src/infrastructure/shared/retry';

describe('retryWithBackoff', () => {
  const options = { retries: 3, initialDelayMs: 100, maxDelayMs: 250 };

  it('retorna na primeira tentativa bem-sucedida', async () => {
    const sleep = jest.fn();

    await expect(retryWithBackoff(async () => 'ok', options, undefined, sleep)).resolves.toBe('ok');
    expect(sleep).not.toHaveBeenCalled();
  });

  it('tenta de novo com backoff exponencial limitado', async () => {
    const operation = jest
      .fn()
      .mockRejectedValueOnce(new Error('1'))
      .mockRejectedValueOnce(new Error('2'))
      .mockRejectedValueOnce(new Error('3'))
      .mockResolvedValue('ok');
    const sleep = jest.fn().mockResolvedValue(undefined);
    const onRetry = jest.fn();

    await expect(retryWithBackoff(operation, options, onRetry, sleep)).resolves.toBe('ok');
    expect(sleep.mock.calls).toEqual([[100], [200], [250]]);
    expect(onRetry).toHaveBeenCalledTimes(3);
    expect(onRetry).toHaveBeenLastCalledWith(3, 250, new Error('3'));
  });

  it('desiste após esgotar as tentativas', async () => {
    const sleep = jest.fn().mockResolvedValue(undefined);

    await expect(
      retryWithBackoff(() => Promise.reject(new Error('down')), { ...options, retries: 1 }, undefined, sleep),
    ).rejects.toThrow('down');
    expect(sleep).toHaveBeenCalledTimes(1);
  });

  it('usa o callback padrão de retry', async () => {
    const operation = jest.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValue(1);

    await expect(retryWithBackoff(operation, options, undefined, jest.fn().mockResolvedValue(undefined))).resolves.toBe(1);
  });

  it('defaultSleep resolve após o tempo pedido', async () => {
    jest.useFakeTimers();
    const promise = defaultSleep(50);
    jest.advanceTimersByTime(50);
    await expect(promise).resolves.toBeUndefined();
    jest.useRealTimers();
  });
});
