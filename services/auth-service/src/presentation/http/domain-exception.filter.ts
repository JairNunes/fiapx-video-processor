import { ArgumentsHost, Catch, ExceptionFilter, HttpStatus } from '@nestjs/common';
import { Response } from 'express';
import { DomainError, EmailAlreadyInUseError, InvalidCredentialsError, UnauthorizedError } from '../../domain/errors';

function statusFor(error: DomainError): number {
  if (error instanceof EmailAlreadyInUseError) {
    return HttpStatus.CONFLICT;
  }
  if (error instanceof InvalidCredentialsError || error instanceof UnauthorizedError) {
    return HttpStatus.UNAUTHORIZED;
  }
  return HttpStatus.BAD_REQUEST;
}

@Catch(DomainError)
export class DomainExceptionFilter implements ExceptionFilter {
  catch(error: DomainError, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const statusCode = statusFor(error);
    response.status(statusCode).json({ statusCode, error: error.name, message: error.message });
  }
}
