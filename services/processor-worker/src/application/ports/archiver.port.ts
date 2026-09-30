export interface ArchiverPort {
  zip(files: string[], destinationPath: string): Promise<void>;
}
