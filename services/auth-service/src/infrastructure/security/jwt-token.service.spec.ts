import { JwtService } from '@nestjs/jwt';
import { UnauthorizedError } from '../../domain/errors';
import { JwtTokenService } from './jwt-token.service';

describe('JwtTokenService', () => {
  const jwt = new JwtService({ secret: 'test-secret', signOptions: { algorithm: 'HS256', expiresIn: '1h' } });
  const service = new JwtTokenService(jwt);

  it('assina HS256 com payload do contrato e expiresIn em segundos', async () => {
    const token = await service.sign({ sub: 'u1', email: 'a@b.c', name: 'A' });

    expect(token.expiresIn).toBe(3600);
    const header = JSON.parse(Buffer.from(token.accessToken.split('.')[0], 'base64url').toString());
    expect(header.alg).toBe('HS256');
    await expect(service.verify(token.accessToken)).resolves.toEqual({ sub: 'u1', email: 'a@b.c', name: 'A' });
  });

  it('rejeita token assinado com outro segredo', async () => {
    const other = new JwtService({ secret: 'other' });
    const token = await other.signAsync({ sub: 'u1', email: 'a@b.c', name: 'A' });

    await expect(service.verify(token)).rejects.toBeInstanceOf(UnauthorizedError);
  });
});
