export interface StoragePort {
  downloadVideo(storageKey: string, destinationPath: string): Promise<void>;
  uploadZip(zipKey: string, sourcePath: string): Promise<void>;
}
