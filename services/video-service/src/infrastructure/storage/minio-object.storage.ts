import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Client } from 'minio';
import { Readable } from 'stream';
import { BucketKind, ObjectStorage } from '../../application/ports/object.storage';
import { APP_CONFIG } from '../../application/ports/tokens';
import { AppConfig } from '../../config';
import { describeError, retryWithBackoff } from '../messaging/retry';

@Injectable()
export class MinioObjectStorage implements ObjectStorage, OnModuleInit {
  private readonly logger = new Logger(MinioObjectStorage.name);
  private readonly client: Client;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {
    this.client = new Client({
      endPoint: config.minio.endPoint,
      port: config.minio.port,
      useSSL: config.minio.useSSL,
      accessKey: config.minio.accessKey,
      secretKey: config.minio.secretKey,
    });
  }

  async onModuleInit(): Promise<void> {
    await retryWithBackoff(() => this.ensureBuckets(), {
      baseDelayMs: 1000,
      maxDelayMs: 15000,
      onRetry: (attempt, error, delay) =>
        this.logger.warn(`MinIO indisponível (tentativa ${attempt}): ${describeError(error)}. Nova tentativa em ${delay}ms`),
    });
  }

  async uploadFile(bucket: BucketKind, key: string, filePath: string): Promise<void> {
    await this.client.fPutObject(this.bucketName(bucket), key, filePath, {});
  }

  async getObjectStream(bucket: BucketKind, key: string): Promise<Readable> {
    return this.client.getObject(this.bucketName(bucket), key);
  }

  private async ensureBuckets(): Promise<void> {
    for (const bucket of [this.config.buckets.videos, this.config.buckets.zips]) {
      if (!(await this.client.bucketExists(bucket))) {
        await this.client.makeBucket(bucket);
        this.logger.log(`Bucket ${bucket} criado`);
      }
    }
  }

  private bucketName(bucket: BucketKind): string {
    return bucket === 'videos' ? this.config.buckets.videos : this.config.buckets.zips;
  }
}
