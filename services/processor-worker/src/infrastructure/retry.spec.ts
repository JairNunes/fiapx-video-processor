import { retryWithBackoff } from './retry';

describe('retryWithBackoff', () => {
  it('returns on first success', async () => {
    const sleep = jest.fn(async () => undefined);
    await expect(
      retryWithBackoff(async () => 'ok', { attempts: 3, initialDelayMs: 100, maxDelayMs: 1000, sleep }),
    ).resolves.toBe('ok');
    expect(sleep).not.toHaveBeenCalled();
  });

  it('retries with exponential backoff capped at maxDelayMs', async () => {
    const sleep = jest.fn(async () => undefined);
    const onRetry = jest.fn();
    const operation = jest
      .fn()
      .mockRejectedValueOnce(new Error('a'))
      .mockRejectedValueOnce(new Error('b'))
      .mockRejectedValueOnce(new Error('c'))
      .mockResolvedValue('ok');

    await expect(
      retryWithBackoff(operation, { attempts: 5, initialDelayMs: 100, maxDelayMs: 250, sleep, onRetry }),
    ).resolves.toBe('ok');
    expect(sleep.mock.calls).toEqual([[100], [200], [250]]);
    expect(onRetry).toHaveBeenCalledTimes(3);
    expect(onRetry).toHaveBeenCalledWith(1, new Error('a'), 100);
  });

  it('throws the last error after exhausting attempts', async () => {
    const sleep = jest.fn(async () => undefined);
    const operation = jest.fn().mockRejectedValueOnce(new Error('first')).mockRejectedValueOnce(new Error('last'));
    await expect(
      retryWithBackoff(operation, { attempts: 2, initialDelayMs: 1, maxDelayMs: 1, sleep }),
    ).rejects.toThrow('last');
    expect(sleep).toHaveBeenCalledTimes(1);
  });
});
