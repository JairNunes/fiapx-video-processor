export interface MetricsPort {
  processingStarted(): () => void;
  videoProcessed(): void;
  videoFailed(): void;
  retryScheduled(): void;
}
