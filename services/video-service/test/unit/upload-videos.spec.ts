import { mkdtempSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { ApplicationError } from '../../src/application/errors';
import { PUBLISH_FAILED_MESSAGE } from '../../src/application/use-cases/upload-videos.use-case';
import { createWorld, World } from '../fakes/world';

const user = { id: 'user-1', email: 'user@fiapx.local' };

function tempFile(name: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'video-spec-'));
  const path = join(dir, name);
  writeFileSync(path, 'fake-video');
  return path;
}

describe('UploadVideosUseCase', () => {
  let world: World;

  beforeEach(() => {
    world = createWorld();
  });

  it('grava no storage, insere PENDING e publica video.uploaded', async () => {
    const result = await world.upload.execute(user, [
      { path: tempFile('a.mp4'), originalName: 'aula.mp4' },
      { path: tempFile('b.mov'), originalName: 'outra.mov' },
    ]);

    expect(result).toEqual([
      { id: '00000000-0000-4000-8000-000000000001', originalName: 'aula.mp4', status: 'PENDING' },
      { id: '00000000-0000-4000-8000-000000000003', originalName: 'outra.mov', status: 'PENDING' },
    ]);
    expect(world.storage.objects.has('videos/user-1/00000000-0000-4000-8000-000000000001/aula.mp4')).toBe(true);
    expect(world.repository.videos.get(result[0].id)?.status).toBe('PENDING');
    expect(world.publisher.published).toHaveLength(2);
    expect(world.publisher.published[0]).toEqual({
      messageId: '00000000-0000-4000-8000-000000000002',
      type: 'video.uploaded',
      occurredAt: '2026-09-29T12:00:00.000Z',
      payload: {
        videoId: result[0].id,
        userId: 'user-1',
        userEmail: 'user@fiapx.local',
        originalName: 'aula.mp4',
        storageKey: `user-1/${result[0].id}/aula.mp4`,
        attempt: 1,
      },
    });
    expect(world.metrics.uploaded).toBe(2);
    expect(world.cache.invalidations).toEqual(['user-1']);
  });

  it('rejeita envio vazio', async () => {
    await expect(world.upload.execute(user, [])).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  });

  it('rejeita mais de 10 arquivos', async () => {
    const files = Array.from({ length: 11 }, (_, i) => ({ path: `/tmp/${i}`, originalName: `${i}.mp4` }));
    await expect(world.upload.execute(user, files)).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  });

  it('rejeita extensão inválida antes de gravar qualquer coisa', async () => {
    await expect(
      world.upload.execute(user, [{ path: '/tmp/x', originalName: 'nota.txt' }]),
    ).rejects.toBeInstanceOf(ApplicationError);
    expect(world.storage.objects.size).toBe(0);
  });

  it('marca FAILED e lança UNAVAILABLE quando o publish falha', async () => {
    world.publisher.failWith = new Error('broker down');

    await expect(
      world.upload.execute(user, [{ path: tempFile('a.mp4'), originalName: 'aula.mp4' }]),
    ).rejects.toMatchObject({ code: 'UNAVAILABLE', message: PUBLISH_FAILED_MESSAGE });

    const [video] = [...world.repository.videos.values()];
    expect(video.status).toBe('FAILED');
    expect(video.errorMessage).toBe(PUBLISH_FAILED_MESSAGE);
    expect(world.metrics.statuses).toEqual(['FAILED']);
    expect(world.metrics.uploaded).toBe(0);
    expect(world.cache.invalidations).toEqual(['user-1']);
  });
});
