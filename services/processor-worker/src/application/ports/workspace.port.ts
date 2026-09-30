export interface WorkspacePaths {
  root: string;
  videoFile: string;
  framesDir: string;
  zipFile: string;
}

export interface WorkspacePort {
  prepare(videoId: string, originalName: string): Promise<WorkspacePaths>;
  cleanup(paths: WorkspacePaths): Promise<void>;
}
