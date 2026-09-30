import { Readable } from 'stream';

export type BucketKind = 'videos' | 'zips';

export interface ObjectStorage {
  uploadFile(bucket: BucketKind, key: string, filePath: string): Promise<void>;
  getObjectStream(bucket: BucketKind, key: string): Promise<Readable>;
}
