import archiver from 'archiver';
import { createWriteStream } from 'node:fs';
import { basename } from 'node:path';
import { ArchiverPort } from '../../application/ports/archiver.port';

export class ZipArchiver implements ArchiverPort {
  zip(files: string[], destinationPath: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const output = createWriteStream(destinationPath);
      const archive = archiver('zip', { zlib: { level: 6 } });
      output.on('close', () => resolve());
      output.on('error', reject);
      archive.on('error', reject);
      archive.on('warning', reject);
      archive.pipe(output);
      for (const file of files) {
        archive.file(file, { name: basename(file) });
      }
      void archive.finalize();
    });
  }
}
