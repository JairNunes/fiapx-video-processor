export type ApplicationErrorCode = 'NOT_FOUND' | 'CONFLICT' | 'UNAVAILABLE' | 'INVALID_INPUT';

export class ApplicationError extends Error {
  constructor(
    readonly code: ApplicationErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'ApplicationError';
  }
}

export const notFound = (message: string) => new ApplicationError('NOT_FOUND', message);
export const conflict = (message: string) => new ApplicationError('CONFLICT', message);
export const unavailable = (message: string) => new ApplicationError('UNAVAILABLE', message);
export const invalidInput = (message: string) => new ApplicationError('INVALID_INPUT', message);
