export class InvalidMessageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidMessageError';
  }
}

export class NoFramesExtractedError extends Error {
  constructor() {
    super('nenhum frame extraído do vídeo');
    this.name = 'NoFramesExtractedError';
  }
}
