import { BadRequestException } from '@nestjs/common';
import { MulterOptions } from '@nestjs/platform-express/multer/interfaces/multer-options.interface';
import { randomUUID } from 'crypto';
import { mkdirSync } from 'fs';
import { rm } from 'fs/promises';
import { diskStorage } from 'multer';
import { extname } from 'path';
import { ALLOWED_VIDEO_EXTENSIONS, isAllowedVideoFile } from '../../domain/video';

type FileCallback = (error: Error | null, accepted: boolean) => void;

export function decodeOriginalName(name: string): string {
  const decoded = Buffer.from(name, 'latin1').toString('utf8');
  return decoded.includes('�') ? name : decoded;
}

export function videoFileFilter(_req: unknown, file: { originalname: string }, callback: FileCallback): void {
  if (isAllowedVideoFile(file.originalname)) {
    callback(null, true);
    return;
  }
  callback(
    new BadRequestException(`Formato não suportado: ${file.originalname}. Aceitos: ${ALLOWED_VIDEO_EXTENSIONS.join(', ')}`),
    false,
  );
}

export function tempFileName(originalName: string): string {
  return `${randomUUID()}${extname(originalName).toLowerCase()}`;
}

export function buildUploadOptions(uploadDir: string, maxUploadMb: number): MulterOptions {
  return {
    storage: diskStorage({
      destination: (_req, _file, callback) => {
        mkdirSync(uploadDir, { recursive: true });
        callback(null, uploadDir);
      },
      filename: (_req, file, callback) => callback(null, tempFileName(file.originalname)),
    }),
    limits: { fileSize: maxUploadMb * 1024 * 1024 },
    fileFilter: videoFileFilter,
  };
}

export async function removeTempFiles(paths: string[]): Promise<void> {
  await Promise.all(paths.map((path) => rm(path, { force: true }).catch(() => undefined)));
}
