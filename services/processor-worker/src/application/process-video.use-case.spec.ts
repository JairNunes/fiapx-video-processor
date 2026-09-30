import { VideoUploadedPayload } from '../domain/events';
import { ArchiverPort } from './ports/archiver.port';
import { EventPublisherPort } from './ports/event-publisher.port';
import { FrameExtractorPort } from './ports/frame-extractor.port';
import { MetricsPort } from './ports/metrics.port';
import { SleeperPort } from './ports/sleeper.port';
import { StoragePort } from './ports/storage.port';
import { WorkspacePaths, WorkspacePort } from './ports/workspace.port';
import { ProcessVideoUseCase } from './process-video.use-case';

const paths: WorkspacePaths = {
  root: '/tmp/fiapx/v1',
  videoFile: '/tmp/fiapx/v1/source.mp4',
  framesDir: '/tmp/fiapx/v1/frames',
  zipFile: '/tmp/fiapx/v1/frames.zip',
};

const input: VideoUploadedPayload = {
  videoId: 'v1',
  userId: 'u1',
  userEmail: 'user@fiapx.local',
  originalName: 'clip.mp4',
  storageKey: 'u1/v1/clip.mp4',
  attempt: 1,
};

function setup() {
  const calls: string[] = [];
  const storage: jest.Mocked<StoragePort> = {
    downloadVideo: jest.fn(async (_key: string, _dest: string) => {
      calls.push('download');
    }),
    uploadZip: jest.fn(async (_key: string, _src: string) => {
      calls.push('upload');
    }),
  };
  const frameExtractor: jest.Mocked<FrameExtractorPort> = {
    extract: jest.fn(async (_video: string, _dir: string, _fps: number) => {
      calls.push('extract');
      return ['/f/frame_0001.png', '/f/frame_0002.png', '/f/frame_0003.png'];
    }),
  };
  const archiver: jest.Mocked<ArchiverPort> = {
    zip: jest.fn(async (_files: string[], _dest: string) => {
      calls.push('zip');
    }),
  };
  const publisher: jest.Mocked<EventPublisherPort> = {
    publish: jest.fn(async (type: string, _payload: unknown) => {
      calls.push(`publish:${type}`);
    }) as unknown as jest.Mocked<EventPublisherPort>['publish'],
  };
  const workspace: jest.Mocked<WorkspacePort> = {
    prepare: jest.fn(async (_id: string, _name: string) => {
      calls.push('prepare');
      return paths;
    }),
    cleanup: jest.fn(async (_paths: WorkspacePaths) => {
      calls.push('cleanup');
    }),
  };
  const sleeper: jest.Mocked<SleeperPort> = {
    sleep: jest.fn(async (ms: number) => {
      calls.push(`sleep:${ms}`);
    }),
  };
  const finish = jest.fn();
  const metrics: jest.Mocked<MetricsPort> = {
    processingStarted: jest.fn(() => finish),
    videoProcessed: jest.fn(),
    videoFailed: jest.fn(),
    retryScheduled: jest.fn(),
  };
  const useCase = new ProcessVideoUseCase(storage, frameExtractor, archiver, publisher, workspace, sleeper, metrics, {
    maxAttempts: 3,
    frameFps: 1,
    retryBackoffMs: 2000,
  });
  return { useCase, calls, storage, frameExtractor, archiver, publisher, workspace, sleeper, metrics, finish };
}

describe('ProcessVideoUseCase', () => {
  it('runs the full pipeline in order and publishes video.processed', async () => {
    const ctx = setup();

    const outcome = await ctx.useCase.execute(input);

    expect(outcome).toEqual({ status: 'processed', zipKey: 'u1/v1.zip', frameCount: 3 });
    expect(ctx.calls).toEqual([
      'publish:video.processing.started',
      'prepare',
      'download',
      'extract',
      'zip',
      'upload',
      'cleanup',
      'publish:video.processed',
    ]);
    expect(ctx.publisher.publish).toHaveBeenNthCalledWith(1, 'video.processing.started', { videoId: 'v1', userId: 'u1' });
    expect(ctx.publisher.publish).toHaveBeenNthCalledWith(2, 'video.processed', {
      videoId: 'v1',
      userId: 'u1',
      zipKey: 'u1/v1.zip',
      frameCount: 3,
    });
    expect(ctx.workspace.prepare).toHaveBeenCalledWith('v1', 'clip.mp4');
    expect(ctx.storage.downloadVideo).toHaveBeenCalledWith('u1/v1/clip.mp4', paths.videoFile);
    expect(ctx.frameExtractor.extract).toHaveBeenCalledWith(paths.videoFile, paths.framesDir, 1);
    expect(ctx.archiver.zip).toHaveBeenCalledWith(
      ['/f/frame_0001.png', '/f/frame_0002.png', '/f/frame_0003.png'],
      paths.zipFile,
    );
    expect(ctx.storage.uploadZip).toHaveBeenCalledWith('u1/v1.zip', paths.zipFile);
    expect(ctx.metrics.videoProcessed).toHaveBeenCalledTimes(1);
    expect(ctx.finish).toHaveBeenCalledTimes(1);
    expect(ctx.sleeper.sleep).not.toHaveBeenCalled();
  });

  it('retries with attempt * backoff and republishes video.uploaded with attempt + 1', async () => {
    const ctx = setup();
    ctx.frameExtractor.extract.mockRejectedValueOnce(new Error('ffmpeg terminou com código 1'));

    const outcome = await ctx.useCase.execute({ ...input, attempt: 2 });

    expect(outcome).toEqual({ status: 'retried', nextAttempt: 3, reason: 'ffmpeg terminou com código 1' });
    expect(ctx.calls).toEqual([
      'publish:video.processing.started',
      'prepare',
      'download',
      'cleanup',
      'sleep:4000',
      'publish:video.uploaded',
    ]);
    expect(ctx.publisher.publish).toHaveBeenLastCalledWith('video.uploaded', { ...input, attempt: 3 });
    expect(ctx.metrics.retryScheduled).toHaveBeenCalledTimes(1);
    expect(ctx.metrics.videoFailed).not.toHaveBeenCalled();
    expect(ctx.finish).toHaveBeenCalledTimes(1);
  });

  it('publishes video.failed when attempts are exhausted', async () => {
    const ctx = setup();
    ctx.storage.downloadVideo.mockRejectedValueOnce(new Error('NoSuchKey'));

    const outcome = await ctx.useCase.execute({ ...input, attempt: 3 });

    expect(outcome).toEqual({ status: 'failed', reason: 'NoSuchKey' });
    expect(ctx.publisher.publish).toHaveBeenLastCalledWith('video.failed', {
      videoId: 'v1',
      userId: 'u1',
      userEmail: 'user@fiapx.local',
      originalName: 'clip.mp4',
      reason: 'NoSuchKey',
    });
    expect(ctx.workspace.cleanup).toHaveBeenCalledWith(paths);
    expect(ctx.sleeper.sleep).not.toHaveBeenCalled();
    expect(ctx.metrics.videoFailed).toHaveBeenCalledTimes(1);
  });

  it('treats zero extracted frames as an error', async () => {
    const ctx = setup();
    ctx.frameExtractor.extract.mockResolvedValueOnce([]);

    const outcome = await ctx.useCase.execute(input);

    expect(outcome).toEqual({ status: 'retried', nextAttempt: 2, reason: 'nenhum frame extraído do vídeo' });
    expect(ctx.archiver.zip).not.toHaveBeenCalled();
    expect(ctx.workspace.cleanup).toHaveBeenCalled();
    expect(ctx.sleeper.sleep).toHaveBeenCalledWith(2000);
  });

  it('handles workspace preparation failure without cleanup of unknown paths', async () => {
    const ctx = setup();
    ctx.workspace.prepare.mockRejectedValueOnce('disk full');

    const outcome = await ctx.useCase.execute({ ...input, attempt: 3 });

    expect(outcome).toEqual({ status: 'failed', reason: 'disk full' });
    expect(ctx.workspace.cleanup).not.toHaveBeenCalled();
  });

  it('truncates long failure reasons', async () => {
    const ctx = setup();
    ctx.archiver.zip.mockRejectedValueOnce(new Error('x'.repeat(5000)));

    const outcome = await ctx.useCase.execute({ ...input, attempt: 3 });

    expect(outcome.status).toBe('failed');
    expect((outcome as { reason: string }).reason).toHaveLength(1000);
  });

  it('propagates failure to publish video.processed', async () => {
    const ctx = setup();
    ctx.publisher.publish.mockImplementation(async (type) => {
      if (type === 'video.processed') {
        throw new Error('channel closed');
      }
    });

    await expect(ctx.useCase.execute(input)).rejects.toThrow('channel closed');
    expect(ctx.finish).toHaveBeenCalledTimes(1);
  });

  it('propagates failure to publish video.processing.started', async () => {
    const ctx = setup();
    ctx.publisher.publish.mockRejectedValueOnce(new Error('broker down'));

    await expect(ctx.useCase.execute(input)).rejects.toThrow('broker down');
    expect(ctx.workspace.prepare).not.toHaveBeenCalled();
    expect(ctx.metrics.processingStarted).not.toHaveBeenCalled();
  });
});
