import { Inject, Injectable } from '@nestjs/common';
import { InvalidCredentialsError } from '../../domain/errors';
import { normalizeEmail } from '../../domain/user';
import { AUTH_METRICS, AuthMetrics } from '../ports/auth-metrics.port';
import { PASSWORD_HASHER, PasswordHasher } from '../ports/password-hasher.port';
import { TOKEN_SERVICE, TokenService } from '../ports/token-service.port';
import { USER_REPOSITORY, UserRepository } from '../ports/user-repository.port';

export interface LoginUserInput {
  email: string;
  password: string;
}

export interface LoginUserOutput {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
}

@Injectable()
export class LoginUserUseCase {
  constructor(
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
    @Inject(PASSWORD_HASHER) private readonly hasher: PasswordHasher,
    @Inject(TOKEN_SERVICE) private readonly tokens: TokenService,
    @Inject(AUTH_METRICS) private readonly metrics: AuthMetrics,
  ) {}

  async execute(input: LoginUserInput): Promise<LoginUserOutput> {
    const user = await this.users.findByEmail(normalizeEmail(input.email));
    const valid = user ? await this.hasher.compare(input.password, user.passwordHash) : false;
    if (!user || !valid) {
      this.metrics.login('failure');
      throw new InvalidCredentialsError();
    }
    const token = await this.tokens.sign({ sub: user.id, email: user.email, name: user.name });
    this.metrics.login('success');
    return { accessToken: token.accessToken, tokenType: 'Bearer', expiresIn: token.expiresIn };
  }
}
