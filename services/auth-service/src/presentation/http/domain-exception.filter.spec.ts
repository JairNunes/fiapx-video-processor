import { ArgumentsHost } from '@nestjs/common';
import { DomainError } from '../../domain/errors';
import { DomainExceptionFilter } from './domain-exception.filter';

class OtherError extends DomainError {}

describe('DomainExceptionFilter', () => {
  it('mapeia erro de domínio desconhecido para 400', () => {
    const json = jest.fn();
    const status = jest.fn().mockReturnValue({ json });
    const host = { switchToHttp: () => ({ getResponse: () => ({ status }) }) } as unknown as ArgumentsHost;

    new DomainExceptionFilter().catch(new OtherError('boom'), host);

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith({ statusCode: 400, error: 'OtherError', message: 'boom' });
  });
});
