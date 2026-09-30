import { Logger } from '@nestjs/common';
import { Before, BeforeAll, Given, Then, When, World as CucumberWorld } from '@cucumber/cucumber';
import { strict as assert } from 'assert';
import { mkdtempSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { MessageDecision } from '../../src/application/ports/message.subscriber';
import { loadConfig } from '../../src/config';
import { VideoDto } from '../../src/domain/video';
import { VideoStatusConsumer } from '../../src/presentation/messaging/video-status.consumer';
import { FakeSubscriber } from '../../test/fakes/in-memory';
import { createWorld, World } from '../../test/fakes/world';

interface ScenarioState extends CucumberWorld {
  app: World;
  consumer: VideoStatusConsumer;
  user: { id: string; email: string };
  videoIds: Map<string, string>;
  lastDecision?: MessageDecision;
}

async function videoByName(state: ScenarioState, name: string): Promise<VideoDto> {
  const id = state.videoIds.get(name);
  assert.ok(id, `vídeo ${name} não foi enviado`);
  return state.app.get.execute(state.user.id, id);
}

async function deliver(state: ScenarioState, type: string, name: string, extra: Record<string, unknown>): Promise<void> {
  const videoId = state.videoIds.get(name);
  const envelope = {
    messageId: `msg-${type}-${name}`,
    type,
    occurredAt: new Date().toISOString(),
    payload: { videoId, userId: state.user.id, ...extra },
  };
  state.lastDecision = await state.consumer.handle(Buffer.from(JSON.stringify(envelope)));
  assert.equal(state.lastDecision, 'ack');
}

BeforeAll(function () {
  Logger.overrideLogger(false);
});

Before(function (this: ScenarioState) {
  this.app = createWorld();
  this.consumer = new VideoStatusConsumer(this.app.applyStatus, new FakeSubscriber(), loadConfig({}));
  this.videoIds = new Map();
});

Given('que a usuária {string} está autenticada', function (this: ScenarioState, email: string) {
  this.user = { id: '11111111-1111-4111-8111-111111111111', email };
});

When('ela envia o vídeo {string}', async function (this: ScenarioState, name: string) {
  const path = join(mkdtempSync(join(tmpdir(), 'bdd-')), name);
  writeFileSync(path, 'conteúdo do vídeo');
  const [video] = await this.app.upload.execute(this.user, [{ path, originalName: name }]);
  this.videoIds.set(name, video.id);
});

Then('o vídeo {string} fica com status {string}', async function (this: ScenarioState, name: string, status: string) {
  assert.equal((await videoByName(this, name)).status, status);
  const listed = await this.app.list.execute(this.user.id);
  assert.equal(listed.find((video) => video.originalName === name)?.status, status);
});

Then('um evento {string} é publicado com attempt {int}', function (this: ScenarioState, type: string, attempt: number) {
  const event = this.app.publisher.published.find((published) => published.type === type);
  assert.ok(event, `evento ${type} não publicado`);
  assert.equal((event.payload as { attempt: number }).attempt, attempt);
});

When('o worker publica {string} para o vídeo {string}', async function (this: ScenarioState, type: string, name: string) {
  await deliver(this, type, name, {});
});

When(
  'o worker publica {string} para o vídeo {string} com {int} frames',
  async function (this: ScenarioState, type: string, name: string, frames: number) {
    const zipKey = `${this.user.id}/${this.videoIds.get(name)}.zip`;
    this.app.storage.put('zips', zipKey);
    await deliver(this, type, name, { zipKey, frameCount: frames });
  },
);

When(
  'o worker publica {string} para o vídeo {string} com motivo {string}',
  async function (this: ScenarioState, type: string, name: string, reason: string) {
    await deliver(this, type, name, { userEmail: this.user.email, originalName: name, reason });
  },
);

Then('o vídeo {string} tem {int} frames e link de download', async function (this: ScenarioState, name: string, frames: number) {
  const video = await videoByName(this, name);
  assert.equal(video.frameCount, frames);
  assert.equal(video.downloadUrl, `/api/videos/${video.id}/download`);
});

Then('ela consegue baixar {string}', async function (this: ScenarioState, fileName: string) {
  const id = this.videoIds.values().next().value as string;
  const download = await this.app.download.execute(this.user.id, id);
  assert.equal(download.fileName, fileName);
});

Then('a mensagem de erro do vídeo {string} é {string}', async function (this: ScenarioState, name: string, message: string) {
  assert.equal((await videoByName(this, name)).errorMessage, message);
});
