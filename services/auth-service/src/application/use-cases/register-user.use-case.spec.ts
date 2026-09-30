import { EmailAlreadyInUseError } from '../../domain/errors';
import { FakePasswordHasher, InMemoryUserRepository, SpyAuthMetrics } from '../../../test/fakes';
import { RegisterUserUseCase } from './register-user.use-case';

describe('RegisterUserUseCase', () => {
  let users: InMemoryUserRepository;
  let metrics: SpyAuthMetrics;
  let useCase: RegisterUserUseCase;

  beforeEach(() => {
    users = new InMemoryUserRepository();
    metrics = new SpyAuthMetrics();
    useCase = new RegisterUserUseCase(users, new FakePasswordHasher(), metrics);
  });

  it('cria usuário com e-mail normalizado e senha com hash', async () => {
    const result = await useCase.execute({ name: ' Maria ', email: ' Maria@FIAPX.local ', password: 'secret123' });

    expect(result).toEqual({ id: expect.any(String), name: 'Maria', email: 'maria@fiapx.local' });
    expect(users.users[0].passwordHash).toBe('hashed:secret123');
    expect(result).not.toHaveProperty('passwordHash');
    expect(metrics.registrations).toBe(1);
  });

  it('rejeita e-mail já cadastrado', async () => {
    await useCase.execute({ name: 'Maria', email: 'maria@fiapx.local', password: 'secret123' });

    await expect(
      useCase.execute({ name: 'Outra', email: 'MARIA@fiapx.local', password: 'secret456' }),
    ).rejects.toBeInstanceOf(EmailAlreadyInUseError);
    expect(metrics.registrations).toBe(1);
  });
});
