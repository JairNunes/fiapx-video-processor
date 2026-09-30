import { Logger, Module } from '@nestjs/common';
import { connect } from 'amqplib';
import { randomUUID } from 'node:crypto';
import { ProcessVideoUseCase } from './application/process-video.use-case';
import {
  ARCHIVER,
  EVENT_PUBLISHER,
  FRAME_EXTRACTOR,
  METRICS,
  SLEEPER,
  STORAGE,
  WORKER_CONFIG,
  WORKSPACE,
} from './application/ports/tokens';
import { ArchiverPort } from './application/ports/archiver.port';
import { EventPublisherPort } from './application/ports/event-publisher.port';
import { FrameExtractorPort } from './application/ports/frame-extractor.port';
import { MetricsPort } from './application/ports/metrics.port';
import { SleeperPort } from './application/ports/sleeper.port';
import { WorkspacePort } from './application/ports/workspace.port';
import { WorkerConfig, loadWorkerConfig } from './config/worker-config';
import { ZipArchiver } from './infrastructure/archive/zip-archiver';
import { FfmpegFrameExtractor } from './infrastructure/ffmpeg/ffmpeg-frame-extractor';
import { FsWorkspace } from './infrastructure/fs/fs-workspace';
import { PrometheusMetrics } from './infrastructure/metrics/prometheus-metrics';
import { AmqpEventPublisher } from './infrastructure/rabbitmq/amqp-event-publisher';
import { RabbitMqClient } from './infrastructure/rabbitmq/rabbitmq.client';
import { MinioStorageAdapter } from './infrastructure/storage/minio-storage.adapter';
import { TimerSleeper } from './infrastructure/time/timer-sleeper';
import { HealthController } from './presentation/http/health.controller';
import { MetricsController } from './presentation/http/metrics.controller';
import { VideoProcessingConsumer } from './presentation/video-processing.consumer';
import { WorkerBootstrap } from './presentation/worker.bootstrap';
import { WORKER_BOOTSTRAP, WorkerLifecycle } from './worker.lifecycle';

const logger = new Logger('ProcessorWorker');

@Module({
  controllers: [HealthController, MetricsController],
  providers: [
    { provide: WORKER_CONFIG, useFactory: () => loadWorkerConfig(process.env) },
    { provide: SLEEPER, useClass: TimerSleeper },
    { provide: METRICS, useFactory: () => new PrometheusMetrics() },
    {
      provide: MinioStorageAdapter,
      inject: [WORKER_CONFIG],
      useFactory: (config: WorkerConfig) => new MinioStorageAdapter(config.minio),
    },
    { provide: STORAGE, useExisting: MinioStorageAdapter },
    { provide: FRAME_EXTRACTOR, useFactory: () => new FfmpegFrameExtractor() },
    { provide: ARCHIVER, useFactory: () => new ZipArchiver() },
    { provide: WORKSPACE, inject: [WORKER_CONFIG], useFactory: (config: WorkerConfig) => new FsWorkspace(config.tmpDir) },
    {
      provide: RabbitMqClient,
      inject: [WORKER_CONFIG, SLEEPER],
      useFactory: (config: WorkerConfig, sleeper: SleeperPort) =>
        new RabbitMqClient(connect, {
          url: config.rabbitmqUrl,
          prefetch: config.prefetch,
          connectAttempts: 10,
          initialDelayMs: 1000,
          maxDelayMs: 15000,
          sleep: (ms) => sleeper.sleep(ms),
          log: (message) => logger.warn(message),
          onConnectionLost: (error) => {
            logger.error(`conexão com RabbitMQ perdida: ${String(error ?? 'fechada')}; encerrando para reinício`);
            process.exit(1);
          },
        }),
    },
    {
      provide: EVENT_PUBLISHER,
      inject: [RabbitMqClient],
      useFactory: (client: RabbitMqClient) =>
        new AmqpEventPublisher(() => client.getConfirmChannel(), randomUUID, () => new Date()),
    },
    {
      provide: ProcessVideoUseCase,
      inject: [STORAGE, FRAME_EXTRACTOR, ARCHIVER, EVENT_PUBLISHER, WORKSPACE, SLEEPER, METRICS, WORKER_CONFIG],
      useFactory: (
        storage: MinioStorageAdapter,
        extractor: FrameExtractorPort,
        archiver: ArchiverPort,
        publisher: EventPublisherPort,
        workspace: WorkspacePort,
        sleeper: SleeperPort,
        metrics: MetricsPort,
        config: WorkerConfig,
      ) =>
        new ProcessVideoUseCase(storage, extractor, archiver, publisher, workspace, sleeper, metrics, {
          maxAttempts: config.maxAttempts,
          frameFps: config.frameFps,
          retryBackoffMs: config.retryBackoffMs,
        }),
    },
    {
      provide: WORKER_BOOTSTRAP,
      inject: [RabbitMqClient, MinioStorageAdapter, ProcessVideoUseCase, SLEEPER],
      useFactory: (client: RabbitMqClient, storage: MinioStorageAdapter, useCase: ProcessVideoUseCase, sleeper: SleeperPort) =>
        new WorkerBootstrap(client, storage, new VideoProcessingConsumer(useCase, logger), logger, {
          storageAttempts: 10,
          initialDelayMs: 1000,
          maxDelayMs: 15000,
          sleep: (ms) => sleeper.sleep(ms),
        }),
    },
    WorkerLifecycle,
  ],
})
export class AppModule {}
