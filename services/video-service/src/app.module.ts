import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { EventPublisher } from './application/ports/event.publisher';
import { Metrics } from './application/ports/metrics';
import { ObjectStorage } from './application/ports/object.storage';
import { Clock, IdGenerator } from './application/ports/system';
import {
  APP_CONFIG,
  CLOCK,
  EVENT_PUBLISHER,
  ID_GENERATOR,
  MESSAGE_SUBSCRIBER,
  METRICS,
  OBJECT_STORAGE,
  VIDEO_CACHE,
  VIDEO_REPOSITORY,
} from './application/ports/tokens';
import { VideoCache } from './application/ports/video.cache';
import { VideoRepository } from './application/ports/video.repository';
import { ApplyStatusEventUseCase } from './application/use-cases/apply-status-event.use-case';
import { DownloadVideoUseCase } from './application/use-cases/download-video.use-case';
import { GetVideoUseCase } from './application/use-cases/get-video.use-case';
import { ListVideosUseCase } from './application/use-cases/list-videos.use-case';
import { UploadVideosUseCase } from './application/use-cases/upload-videos.use-case';
import { loadConfig } from './config';
import { RedisVideoCache } from './infrastructure/cache/redis-video.cache';
import { RabbitMqClient } from './infrastructure/messaging/rabbitmq.client';
import { PromMetrics } from './infrastructure/observability/prom-metrics';
import { pgPoolProvider } from './infrastructure/persistence/pg-pool.provider';
import { PgVideoRepository } from './infrastructure/persistence/pg-video.repository';
import { MinioObjectStorage } from './infrastructure/storage/minio-object.storage';
import { SystemClock, UuidGenerator } from './infrastructure/system';
import { ApplicationErrorFilter } from './presentation/http/application-error.filter';
import { HealthController } from './presentation/http/health.controller';
import { JwtAuthGuard } from './presentation/http/jwt-auth.guard';
import { VideosController } from './presentation/http/videos.controller';
import { VideoStatusConsumer } from './presentation/messaging/video-status.consumer';

@Module({
  imports: [JwtModule.register({})],
  controllers: [HealthController, VideosController],
  providers: [
    { provide: APP_CONFIG, useFactory: () => loadConfig() },
    { provide: APP_FILTER, useClass: ApplicationErrorFilter },
    pgPoolProvider,
    PromMetrics,
    RabbitMqClient,
    JwtAuthGuard,
    { provide: VIDEO_REPOSITORY, useClass: PgVideoRepository },
    { provide: OBJECT_STORAGE, useClass: MinioObjectStorage },
    { provide: VIDEO_CACHE, useClass: RedisVideoCache },
    { provide: EVENT_PUBLISHER, useExisting: RabbitMqClient },
    { provide: MESSAGE_SUBSCRIBER, useExisting: RabbitMqClient },
    { provide: METRICS, useExisting: PromMetrics },
    { provide: ID_GENERATOR, useClass: UuidGenerator },
    { provide: CLOCK, useClass: SystemClock },
    {
      provide: UploadVideosUseCase,
      inject: [VIDEO_REPOSITORY, OBJECT_STORAGE, EVENT_PUBLISHER, VIDEO_CACHE, METRICS, ID_GENERATOR, CLOCK],
      useFactory: (
        repository: VideoRepository,
        storage: ObjectStorage,
        publisher: EventPublisher,
        cache: VideoCache,
        metrics: Metrics,
        ids: IdGenerator,
        clock: Clock,
      ) => new UploadVideosUseCase(repository, storage, publisher, cache, metrics, ids, clock),
    },
    {
      provide: ListVideosUseCase,
      inject: [VIDEO_REPOSITORY, VIDEO_CACHE],
      useFactory: (repository: VideoRepository, cache: VideoCache) => new ListVideosUseCase(repository, cache),
    },
    {
      provide: GetVideoUseCase,
      inject: [VIDEO_REPOSITORY],
      useFactory: (repository: VideoRepository) => new GetVideoUseCase(repository),
    },
    {
      provide: DownloadVideoUseCase,
      inject: [VIDEO_REPOSITORY, OBJECT_STORAGE],
      useFactory: (repository: VideoRepository, storage: ObjectStorage) => new DownloadVideoUseCase(repository, storage),
    },
    {
      provide: ApplyStatusEventUseCase,
      inject: [VIDEO_REPOSITORY, VIDEO_CACHE, METRICS],
      useFactory: (repository: VideoRepository, cache: VideoCache, metrics: Metrics) =>
        new ApplyStatusEventUseCase(repository, cache, metrics),
    },
    VideoStatusConsumer,
  ],
})
export class AppModule {}
