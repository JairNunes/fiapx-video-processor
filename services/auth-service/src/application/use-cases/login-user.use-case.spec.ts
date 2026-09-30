import { TokenService } from '../ports/token-service.port';
import { InvalidCredentialsError } from '../../domain/errors';
import { FakePasswordHasher, InMemoryUserRepository, SpyAuthMetrics } from '../../../test/fakes';
import { LoginUserUseCase } from './login-user.use-case';

describe('LoginUserUseCase', () => {
  let users: InMemoryUserRepository;
  let metrics: SpyAuthMetrics;
  let tokens: jest.Mocked<TokenService>;
  let useCase: LoginUserUseCase;

  beforeEach(async () => {
    users = new InMemoryUserRepository();
    metrics = new SpyAuthMetrics();
    tokens = { sign: jest.fn().mockResolvedValue({ accessToken: 'jwt', expiresIn: 3600 }), verify: jest.fn() };
    useCase = new LoginUserUseCase(users, new FakePasswordHasher(), tokens, metrics);
    await users.create({ name: 'Maria', email: 'maria@fiapx.local', passwordHash: 'hashed:secret123' });
  });

  it('emite token Bearer com payload sub/email/name', async () => {
    const result = await useCase.execute({ email: 'MARIA@fiapx.local', password: 'secret123' });

    expect(result).toEqual({ accessToken: 'jwt', tokenType: 'Bearer', expiresIn: 3600 });
    expect(tokens.sign).toHaveBeenCalledWith({ sub: users.users[0].id, email: 'maria@fiapx.local', name: 'Maria' });
    expect(metrics.logins).toEqual(['success']);
  });

  it('falha com senha errada', async () => {
    await expect(useCase.execute({ email: 'maria@fiapx.local', password: 'wrong' })).rejects.toBeInstanceOf(
      InvalidCredentialsError,
    );
    expect(tokens.sign).not.toHaveBeenCalled();
    expect(metrics.logins).toEqual(['failure']);
  });

  it('falha com e-mail inexistente', async () => {
    await expect(useCase.execute({ email: 'x@fiapx.local', password: 'secret123' })).rejects.toBeInstanceOf(
      InvalidCredentialsError,
    );
    expect(metrics.logins).toEqual(['failure']);
  });
});
