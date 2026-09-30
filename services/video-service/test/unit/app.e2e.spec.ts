import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { existsSync, readdirSync } from 'fs';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import {
  CLOCK,
  ID_GENERATOR,
  OBJECT_STORAGE,
  VIDEO_CACHE,
  VIDEO_REPOSITORY,
} from '../../src/application/ports/tokens';
import { RabbitMqClient } from '../../src/infrastructure/messaging/rabbitmq.client';
import { PG_POOL } from '../../src/infrastructure/persistence/pg-pool.provider';
import { VideoStatusConsumer } from '../../src/presentation/messaging/video-status.consumer';
import {
  FakeEventPublisher,
  FakeSubscriber,
  FixedClock,
  InMemoryObjectStorage,
  InMemoryVideoCache,
  InMemoryVideoRepository,
  SequentialIds,
} from '../fakes/in-memory';

const UPLOAD_DIR = '/tmp/fiapx-uploads';

describe('video-service HTTP (e2e com fakes)', () => {
  let app: INestApplication;
  let token: string;
  const repository = new InMemoryVideoRepository();
  const storage = new InMemoryObjectStorage();
  const cache = new InMemoryVideoCache();
  const publisher = new FakeEventPublisher();
  const subscriber = new FakeSubscriber();

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PG_POOL)
      .useValue({})
      .overrideProvider(VIDEO_REPOSITORY)
      .useValue(repository)
      .overrideProvider(OBJECT_STORAGE)
      .useValue(storage)
      .overrideProvider(VIDEO_CACHE)
      .useValue(cache)
      .overrideProvider(RabbitMqClient)
      .useValue({ publish: publisher.publish.bind(publisher), subscribe: subscriber.subscribe.bind(subscriber) })
      .overrideProvider(ID_GENERATOR)
      .useValue(new SequentialIds())
      .overrideProvider(CLOCK)
      .useValue(new FixedClock())
      .compile();
    app = moduleRef.createNestApplication({ logger: false });
    await app.init();
    moduleRef.get(VideoStatusConsumer).requeueDelayMs = 0;
    token = await new JwtService().signAsync(
      { sub: '11111111-1111-4111-8111-111111111111', email: 'ana@fiapx.local', name: 'Ana' },
      { secret: process.env.JWT_SECRET ?? 'fiapx-dev-secret' },
    );
  });

  afterAll(async () => {
    await app.close();
  });

  const auth = () => ({ Authorization: `Bearer ${token}` });
  const tempFilesLeft = () => (existsSync(UPLOAD_DIR) ? readdirSync(UPLOAD_DIR).length : 0);

  it('health e metrics são públicos', async () => {
    await request(app.getHttpServer()).get('/health').expect(200, { status: 'ok' });
    const metrics = await request(app.getHttpServer()).get('/metrics').expect(200);
    expect(metrics.text).toContain('fiapx_videos_uploaded_total');
  });

  it('exige Bearer em /videos', async () => {
    await request(app.getHttpServer()).get('/videos').expect(401);
  });

  it('fluxo completo: upload 202, listagem, status via fila e download', async () => {
    const before = tempFilesLeft();
    const upload = await request(app.getHttpServer())
      .post('/videos')
      .set(auth())
      .attach('videos', Buffer.from('video-bytes'), 'aula.mp4')
      .expect(202);

    const [video] = upload.body.videos;
    expect(video).toMatchObject({ originalName: 'aula.mp4', status: 'PENDING' });
    expect(publisher.published).toHaveLength(1);
    expect(tempFilesLeft()).toBe(before);

    const list = await request(app.getHttpServer()).get('/videos').set(auth()).expect(200);
    expect(list.body.videos).toHaveLength(1);

    await request(app.getHttpServer()).get(`/videos/${video.id}/download`).set(auth()).expect(409);

    const zipKey = `11111111-1111-4111-8111-111111111111/${video.id}.zip`;
    storage.put('zips', zipKey);
    const handler = subscriber.handlers.get('video.status')!;
    const decision = await handler(
      Buffer.from(
        JSON.stringify({
          messageId: 'm',
          type: 'video.processed',
          occurredAt: new Date().toISOString(),
          payload: { videoId: video.id, userId: '11111111-1111-4111-8111-111111111111', zipKey, frameCount: 9 },
        }),
      ),
    );
    expect(decision).toBe('ack');

    const detail = await request(app.getHttpServer()).get(`/videos/${video.id}`).set(auth()).expect(200);
    expect(detail.body).toMatchObject({ status: 'DONE', frameCount: 9, downloadUrl: `/api/videos/${video.id}/download` });

    const download = await request(app.getHttpServer()).get(`/videos/${video.id}/download`).set(auth()).expect(200);
    expect(download.headers['content-type']).toBe('application/zip');
    expect(download.headers['content-disposition']).toBe('attachment; filename="frames_aula.zip"');
  });

  it('rejeita extensão inválida com 400', async () => {
    await request(app.getHttpServer())
      .post('/videos')
      .set(auth())
      .attach('videos', Buffer.from('x'), 'nota.txt')
      .expect(400);
  });

  it('rejeita envio sem arquivos com 400', async () => {
    await request(app.getHttpServer()).post('/videos').set(auth()).field('x', 'y').expect(400);
  });

  it('responde 503 e marca FAILED quando o publish falha', async () => {
    publisher.failWith = new Error('down');
    const response = await request(app.getHttpServer())
      .post('/videos')
      .set(auth())
      .attach('videos', Buffer.from('v'), 'b.webm')
      .expect(503);
    publisher.failWith = null;
    expect(response.body.error).toBe('UNAVAILABLE');
    expect([...repository.videos.values()].some((video) => video.status === 'FAILED')).toBe(true);
  });

  it('404 para id inexistente e 400 para id inválido', async () => {
    await request(app.getHttpServer()).get('/videos/22222222-2222-4222-8222-222222222222').set(auth()).expect(404);
    await request(app.getHttpServer()).get('/videos/nao-uuid').set(auth()).expect(400);
  });
});
