import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { IssuedToken, TokenPayload, TokenService } from '../../application/ports/token-service.port';
import { UnauthorizedError } from '../../domain/errors';

@Injectable()
export class JwtTokenService implements TokenService {
  constructor(private readonly jwt: JwtService) {}

  async sign(payload: TokenPayload): Promise<IssuedToken> {
    const accessToken = await this.jwt.signAsync({ sub: payload.sub, email: payload.email, name: payload.name });
    const decoded = this.jwt.decode<{ iat: number; exp: number }>(accessToken);
    return { accessToken, expiresIn: decoded.exp - decoded.iat };
  }

  async verify(token: string): Promise<TokenPayload> {
    try {
      const decoded = await this.jwt.verifyAsync<TokenPayload>(token, { algorithms: ['HS256'] });
      return { sub: decoded.sub, email: decoded.email, name: decoded.name };
    } catch {
      throw new UnauthorizedError('Invalid or expired token');
    }
  }
}
