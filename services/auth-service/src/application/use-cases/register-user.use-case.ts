import { Inject, Injectable } from '@nestjs/common';
import { EmailAlreadyInUseError } from '../../domain/errors';
import { normalizeEmail, PublicUser, toPublicUser } from '../../domain/user';
import { AUTH_METRICS, AuthMetrics } from '../ports/auth-metrics.port';
import { PASSWORD_HASHER, PasswordHasher } from '../ports/password-hasher.port';
import { USER_REPOSITORY, UserRepository } from '../ports/user-repository.port';

export interface RegisterUserInput {
  name: string;
  email: string;
  password: string;
}

@Injectable()
export class RegisterUserUseCase {
  constructor(
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
    @Inject(PASSWORD_HASHER) private readonly hasher: PasswordHasher,
    @Inject(AUTH_METRICS) private readonly metrics: AuthMetrics,
  ) {}

  async execute(input: RegisterUserInput): Promise<PublicUser> {
    const email = normalizeEmail(input.email);
    if (await this.users.findByEmail(email)) {
      throw new EmailAlreadyInUseError();
    }
    const passwordHash = await this.hasher.hash(input.password);
    const user = await this.users.create({ name: input.name.trim(), email, passwordHash });
    this.metrics.registration();
    return toPublicUser(user);
  }
}
