import * as Minio from 'minio';
import { StoragePort } from '../../application/ports/storage.port';
import { MinioConfig } from '../../config/worker-config';

export class MinioStorageAdapter implements StoragePort {
  private readonly client: Minio.Client;

  constructor(private readonly config: MinioConfig) {
    this.client = new Minio.Client({
      endPoint: config.endPoint,
      port: config.port,
      useSSL: config.useSSL,
      accessKey: config.accessKey,
      secretKey: config.secretKey,
    });
  }

  async ensureZipBucket(): Promise<void> {
    const exists = await this.client.bucketExists(this.config.bucketZips);
    if (!exists) {
      await this.client.makeBucket(this.config.bucketZips);
    }
  }

  async downloadVideo(storageKey: string, destinationPath: string): Promise<void> {
    await this.client.fGetObject(this.config.bucketVideos, storageKey, destinationPath);
  }

  async uploadZip(zipKey: string, sourcePath: string): Promise<void> {
    await this.client.fPutObject(this.config.bucketZips, zipKey, sourcePath, { 'Content-Type': 'application/zip' });
  }
}
