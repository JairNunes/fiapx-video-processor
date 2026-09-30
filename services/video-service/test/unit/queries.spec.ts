import { mkdtempSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { createWorld, World } from '../fakes/world';

const user = { id: 'user-1', email: 'user@fiapx.local' };

async function uploadOne(world: World, name: string): Promise<string> {
  const path = join(mkdtempSync(join(tmpdir(), 'q-')), name);
  writeFileSync(path, 'x');
  const [video] = await world.upload.execute(user, [{ path, originalName: name }]);
  return video.id;
}

async function streamToString(stream: NodeJS.ReadableStream): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.from(chunk as Buffer));
  }
  return Buffer.concat(chunks).toString();
}

describe('consultas de vídeo', () => {
  let world: World;

  beforeEach(() => {
    world = createWorld();
  });

  it('lista do repositório ordenado desc e grava cache', async () => {
    const first = await uploadOne(world, 'a.mp4');
    const second = await uploadOne(world, 'b.mp4');

    const videos = await world.list.execute('user-1');

    expect(videos.map((video) => video.id)).toEqual([second, first]);
    expect(world.cache.store.get('user-1')).toEqual(videos);
  });

  it('usa o cache quando existe', async () => {
    const cached = [{ id: 'c' }] as never;
    world.cache.store.set('user-1', cached);
    expect(await world.list.execute('user-1')).toBe(cached);
  });

  it('busca vídeo do dono e esconde de outros usuários', async () => {
    const id = await uploadOne(world, 'a.mp4');
    expect((await world.get.execute('user-1', id)).status).toBe('PENDING');
    await expect(world.get.execute('outro', id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(world.get.execute('user-1', 'nao-existe')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('download exige DONE', async () => {
    const id = await uploadOne(world, 'a.mp4');
    await expect(world.download.execute('user-1', id)).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('faz stream do zip quando DONE', async () => {
    const id = await uploadOne(world, 'minha aula.mp4');
    const zipKey = `user-1/${id}.zip`;
    world.storage.put('zips', zipKey);
    await world.repository.changeStatus(id, ['PENDING'], { status: 'DONE', zipKey, frameCount: 5 });

    const result = await world.download.execute('user-1', id);

    expect(result.fileName).toBe('frames_minha aula.zip');
    expect(await streamToString(result.stream)).toBe(`zip:${zipKey}`);
  });

  it('usa a chave padrão quando o zipKey não foi gravado', async () => {
    const id = await uploadOne(world, 'a.mp4');
    world.storage.put('zips', `user-1/${id}.zip`);
    await world.repository.changeStatus(id, ['PENDING'], { status: 'DONE' });

    await expect(world.download.execute('user-1', id)).resolves.toMatchObject({ fileName: 'frames_a.zip' });
  });
});
