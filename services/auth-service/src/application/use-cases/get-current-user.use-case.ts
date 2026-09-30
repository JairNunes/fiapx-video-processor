import { Inject, Injectable } from '@nestjs/common';
import { UnauthorizedError } from '../../domain/errors';
import { PublicUser, toPublicUser } from '../../domain/user';
import { USER_REPOSITORY, UserRepository } from '../ports/user-repository.port';

@Injectable()
export class GetCurrentUserUseCase {
  constructor(@Inject(USER_REPOSITORY) private readonly users: UserRepository) {}

  async execute(userId: string): Promise<PublicUser> {
    const user = await this.users.findById(userId);
    if (!user) {
      throw new UnauthorizedError('User no longer exists');
    }
    return toPublicUser(user);
  }
}
