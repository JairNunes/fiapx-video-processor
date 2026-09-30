import { spawn } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { FrameExtractorPort } from '../../application/ports/frame-extractor.port';

const STDERR_TAIL = 2000;

export class FfmpegFrameExtractor implements FrameExtractorPort {
  constructor(private readonly binary = 'ffmpeg') {}

  async extract(videoPath: string, outputDir: string, fps: number): Promise<string[]> {
    await this.run([
      '-hide_banner',
      '-loglevel',
      'error',
      '-i',
      videoPath,
      '-vf',
      `fps=${fps}`,
      '-y',
      join(outputDir, 'frame_%04d.png'),
    ]);
    const entries = await readdir(outputDir);
    return entries
      .filter((name) => name.startsWith('frame_') && name.endsWith('.png'))
      .sort()
      .map((name) => join(outputDir, name));
  }

  private run(args: string[]): Promise<void> {
    return new Promise((resolve, reject) => {
      const child = spawn(this.binary, args, { stdio: ['ignore', 'ignore', 'pipe'] });
      let stderr = '';
      child.stderr.on('data', (chunk: Buffer) => {
        stderr = (stderr + chunk.toString('utf8')).slice(-STDERR_TAIL);
      });
      child.on('error', (error) => reject(new Error(`falha ao executar ffmpeg: ${error.message}`)));
      child.on('close', (code, signal) => {
        if (code === 0) {
          resolve();
          return;
        }
        const exit = signal ? `sinal ${signal}` : `código ${code}`;
        reject(new Error(`ffmpeg terminou com ${exit}: ${stderr.trim()}`));
      });
    });
  }
}
