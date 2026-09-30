import { UnauthorizedError } from '../../domain/errors';
import { InMemoryUserRepository } from '../../../test/fakes';
import { GetCurrentUserUseCase } from './get-current-user.use-case';

describe('GetCurrentUserUseCase', () => {
  it('retorna o usuário público', async () => {
    const users = new InMemoryUserRepository();
    const user = await users.create({ name: 'Maria', email: 'maria@fiapx.local', passwordHash: 'h' });

    await expect(new GetCurrentUserUseCase(users).execute(user.id)).resolves.toEqual({
      id: user.id,
      name: 'Maria',
      email: 'maria@fiapx.local',
    });
  });

  it('rejeita usuário inexistente', async () => {
    await expect(new GetCurrentUserUseCase(new InMemoryUserRepository()).execute('nope')).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
  });
});
