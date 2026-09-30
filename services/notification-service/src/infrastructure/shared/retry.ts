export interface RetryOptions {
  retries: number;
  initialDelayMs: number;
  maxDelayMs: number;
}

export type Sleep = (ms: number) => Promise<void>;

export const defaultSleep: Sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function retryWithBackoff<T>(
  operation: () => Promise<T>,
  options: RetryOptions,
  onRetry: (attempt: number, delayMs: number, error: unknown) => void = () => undefined,
  sleep: Sleep = defaultSleep,
): Promise<T> {
  let attempt = 0;
  for (;;) {
    try {
      return await operation();
    } catch (error) {
      attempt += 1;
      if (attempt > options.retries) {
        throw error;
      }
      const delayMs = Math.min(options.initialDelayMs * 2 ** (attempt - 1), options.maxDelayMs);
      onRetry(attempt, delayMs, error);
      await sleep(delayMs);
    }
  }
}
