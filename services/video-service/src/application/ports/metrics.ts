import { VideoStatus } from '../../domain/video';

export interface Metrics {
  videoUploaded(): void;
  statusApplied(status: VideoStatus): void;
}
