export interface RetryOptions {
  attempts: number;
  initialDelayMs: number;
  maxDelayMs: number;
  sleep: (ms: number) => Promise<void>;
  onRetry?: (attempt: number, error: unknown, delayMs: number) => void;
}

export async function retryWithBackoff<T>(operation: () => Promise<T>, options: RetryOptions): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= options.attempts; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (attempt === options.attempts) {
        break;
      }
      const delay = Math.min(options.initialDelayMs * 2 ** (attempt - 1), options.maxDelayMs);
      options.onRetry?.(attempt, error, delay);
      await options.sleep(delay);
    }
  }
  throw lastError;
}
