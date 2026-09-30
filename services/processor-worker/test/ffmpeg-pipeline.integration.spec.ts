import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { ZipArchiver } from '../src/infrastructure/archive/zip-archiver';
import { FfmpegFrameExtractor } from '../src/infrastructure/ffmpeg/ffmpeg-frame-extractor';
import { FsWorkspace } from '../src/infrastructure/fs/fs-workspace';

const hasFfmpeg = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0;
const describeIfFfmpeg = hasFfmpeg ? describe : describe.skip;

describeIfFfmpeg('ffmpeg pipeline (integração)', () => {
  let baseDir: string;

  beforeAll(async () => {
    baseDir = await mkdtemp(join(tmpdir(), 'fiapx-it-'));
  });

  afterAll(async () => {
    await rm(baseDir, { recursive: true, force: true });
  });

  it('extrai 1 frame por segundo e gera um zip com os PNGs', async () => {
    const workspace = new FsWorkspace(baseDir);
    const paths = await workspace.prepare('video-123', 'clip.mp4');
    execFileSync('ffmpeg', [
      '-hide_banner',
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      'testsrc=duration=3:size=320x240:rate=10',
      '-pix_fmt',
      'yuv420p',
      '-y',
      paths.videoFile,
    ]);

    const frames = await new FfmpegFrameExtractor().extract(paths.videoFile, paths.framesDir, 1);
    expect(frames.map((frame) => basename(frame))).toEqual(['frame_0001.png', 'frame_0002.png', 'frame_0003.png']);

    await new ZipArchiver().zip(frames, paths.zipFile);
    const zip = await readFile(paths.zipFile);
    expect(zip.subarray(0, 2).toString()).toBe('PK');
    for (const frame of frames) {
      expect(zip.includes(Buffer.from(basename(frame)))).toBe(true);
    }

    await workspace.cleanup(paths);
    await expect(stat(paths.root)).rejects.toThrow();
  });

  it('rejeita arquivo que não é vídeo', async () => {
    const workspace = new FsWorkspace(baseDir);
    const paths = await workspace.prepare('bad', 'x.mp4');
    await writeFile(paths.videoFile, 'not a video');
    await expect(new FfmpegFrameExtractor().extract(paths.videoFile, paths.framesDir, 1)).rejects.toThrow(
      /ffmpeg terminou com código/,
    );
    await workspace.cleanup(paths);
  });

  it('rejeita quando o binário não existe', async () => {
    await expect(new FfmpegFrameExtractor('ffmpeg-inexistente').extract('/x', baseDir, 1)).rejects.toThrow(
      /falha ao executar ffmpeg/,
    );
  });
});
