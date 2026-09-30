import { mkdtempSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { StatusEvent } from '../../src/application/events';
import { createWorld, World } from '../fakes/world';

const user = { id: 'user-1', email: 'user@fiapx.local' };

const started = (videoId: string): StatusEvent => ({
  messageId: 'm1',
  type: 'video.processing.started',
  occurredAt: '2026-09-29T12:00:00.000Z',
  payload: { videoId, userId: 'user-1' },
});

const processed = (videoId: string): StatusEvent => ({
  messageId: 'm2',
  type: 'video.processed',
  occurredAt: '2026-09-29T12:00:00.000Z',
  payload: { videoId, userId: 'user-1', zipKey: `user-1/${videoId}.zip`, frameCount: 12 },
});

const failed = (videoId: string): StatusEvent => ({
  messageId: 'm3',
  type: 'video.failed',
  occurredAt: '2026-09-29T12:00:00.000Z',
  payload: { videoId, userId: 'user-1', userEmail: 'user@fiapx.local', originalName: 'a.mp4', reason: 'ffmpeg falhou' },
});

describe('ApplyStatusEventUseCase', () => {
  let world: World;
  let videoId: string;

  beforeEach(async () => {
    world = createWorld();
    const path = join(mkdtempSync(join(tmpdir(), 's-')), 'a.mp4');
    writeFileSync(path, 'x');
    [{ id: videoId }] = await world.upload.execute(user, [{ path, originalName: 'a.mp4' }]);
    world.cache.invalidations.length = 0;
  });

  it('aplica PENDING -> PROCESSING -> DONE', async () => {
    const before = world.repository.videos.get(videoId)!.updatedAt.getTime();

    expect(await world.applyStatus.execute(started(videoId))).toBe('applied');
    expect(await world.applyStatus.execute(processed(videoId))).toBe('applied');

    const video = world.repository.videos.get(videoId)!;
    expect(video.status).toBe('DONE');
    expect(video.frameCount).toBe(12);
    expect(video.zipKey).toBe(`user-1/${videoId}.zip`);
    expect(video.updatedAt.getTime()).toBeGreaterThan(before);
    expect(world.metrics.statuses).toEqual(['PROCESSING', 'DONE']);
    expect(world.cache.invalidations).toEqual(['user-1', 'user-1']);
  });

  it('aplica FAILED com o motivo', async () => {
    expect(await world.applyStatus.execute(failed(videoId))).toBe('applied');
    const video = world.repository.videos.get(videoId)!;
    expect(video.status).toBe('FAILED');
    expect(video.errorMessage).toBe('ffmpeg falhou');
  });

  it('ignora regressões e duplicatas', async () => {
    await world.applyStatus.execute(processed(videoId));

    expect(await world.applyStatus.execute(started(videoId))).toBe('ignored');
    expect(await world.applyStatus.execute(processed(videoId))).toBe('ignored');
    expect(await world.applyStatus.execute(failed(videoId))).toBe('ignored');
    expect(world.repository.videos.get(videoId)!.status).toBe('DONE');
    expect(world.metrics.statuses).toEqual(['DONE']);
  });

  it('ignora vídeo inexistente', async () => {
    expect(await world.applyStatus.execute(started('nao-existe'))).toBe('ignored');
    expect(world.cache.invalidations).toEqual([]);
  });
});
