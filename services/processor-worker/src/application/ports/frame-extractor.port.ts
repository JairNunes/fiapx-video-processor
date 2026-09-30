export interface FrameExtractorPort {
  extract(videoPath: string, outputDir: string, fps: number): Promise<string[]>;
}
