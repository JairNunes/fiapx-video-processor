import { ApplyStatusEventUseCase } from '../../src/application/use-cases/apply-status-event.use-case';
import { DownloadVideoUseCase } from '../../src/application/use-cases/download-video.use-case';
import { GetVideoUseCase } from '../../src/application/use-cases/get-video.use-case';
import { ListVideosUseCase } from '../../src/application/use-cases/list-videos.use-case';
import { UploadVideosUseCase } from '../../src/application/use-cases/upload-videos.use-case';
import {
  FakeEventPublisher,
  FakeMetrics,
  FixedClock,
  InMemoryObjectStorage,
  InMemoryVideoCache,
  InMemoryVideoRepository,
  SequentialIds,
} from './in-memory';

export function createWorld() {
  const clock = new FixedClock();
  const repository = new InMemoryVideoRepository(clock);
  const storage = new InMemoryObjectStorage();
  const publisher = new FakeEventPublisher();
  const cache = new InMemoryVideoCache();
  const metrics = new FakeMetrics();
  const ids = new SequentialIds();
  return {
    clock,
    repository,
    storage,
    publisher,
    cache,
    metrics,
    ids,
    upload: new UploadVideosUseCase(repository, storage, publisher, cache, metrics, ids, clock),
    list: new ListVideosUseCase(repository, cache),
    get: new GetVideoUseCase(repository),
    download: new DownloadVideoUseCase(repository, storage),
    applyStatus: new ApplyStatusEventUseCase(repository, cache, metrics),
  };
}

export type World = ReturnType<typeof createWorld>;
