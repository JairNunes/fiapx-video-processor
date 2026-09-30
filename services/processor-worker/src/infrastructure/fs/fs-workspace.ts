import { mkdir, rm } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { WorkspacePaths, WorkspacePort } from '../../application/ports/workspace.port';

export class FsWorkspace implements WorkspacePort {
  constructor(private readonly baseDir: string) {}

  async prepare(videoId: string, originalName: string): Promise<WorkspacePaths> {
    const root = join(this.baseDir, videoId.replace(/[^A-Za-z0-9_-]/g, '_'));
    await rm(root, { recursive: true, force: true });
    const framesDir = join(root, 'frames');
    await mkdir(framesDir, { recursive: true });
    const extension = extname(originalName).replace(/[^A-Za-z0-9.]/g, '');
    return {
      root,
      videoFile: join(root, `source${extension}`),
      framesDir,
      zipFile: join(root, 'frames.zip'),
    };
  }

  async cleanup(paths: WorkspacePaths): Promise<void> {
    await rm(paths.root, { recursive: true, force: true }).catch(() => undefined);
  }
}
