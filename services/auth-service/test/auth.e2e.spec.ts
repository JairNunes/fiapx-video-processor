import { INestApplication } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AUTH_METRICS } from '../src/application/ports/auth-metrics.port';
import { PASSWORD_HASHER } from '../src/application/ports/password-hasher.port';
import { TOKEN_SERVICE } from '../src/application/ports/token-service.port';
import { USER_REPOSITORY } from '../src/application/ports/user-repository.port';
import { GetCurrentUserUseCase } from '../src/application/use-cases/get-current-user.use-case';
import { LoginUserUseCase } from '../src/application/use-cases/login-user.use-case';
import { RegisterUserUseCase } from '../src/application/use-cases/register-user.use-case';
import { PrometheusAuthMetrics } from '../src/infrastructure/metrics/prometheus-auth-metrics';
import { JwtTokenService } from '../src/infrastructure/security/jwt-token.service';
import { AuthController } from '../src/presentation/http/auth.controller';
import { configureApp } from '../src/presentation/http/configure-app';
import { HealthController } from '../src/presentation/http/health.controller';
import { MetricsController } from '../src/presentation/http/metrics.controller';
import { FakePasswordHasher, InMemoryUserRepository } from './fakes';

describe('auth-service HTTP', () => {
  let app: INestApplication;
  let users: InMemoryUserRepository;

  beforeEach(async () => {
    users = new InMemoryUserRepository();
    const moduleRef = await Test.createTestingModule({
      imports: [JwtModule.register({ secret: 'e2e-secret', signOptions: { algorithm: 'HS256', expiresIn: '1h' } })],
      controllers: [AuthController, HealthController, MetricsController],
      providers: [
        PrometheusAuthMetrics,
        { provide: USER_REPOSITORY, useValue: users },
        { provide: PASSWORD_HASHER, useClass: FakePasswordHasher },
        { provide: TOKEN_SERVICE, useClass: JwtTokenService },
        { provide: AUTH_METRICS, useExisting: PrometheusAuthMetrics },
        RegisterUserUseCase,
        LoginUserUseCase,
        GetCurrentUserUseCase,
      ],
    }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  const register = () =>
    request(app.getHttpServer())
      .post('/auth/register')
      .send({ name: 'Maria', email: 'maria@fiapx.local', password: 'secret123', role: 'admin' });

  it('GET /health', async () => {
    await request(app.getHttpServer()).get('/health').expect(200, { status: 'ok' });
  });

  it('fluxo register → login → me', async () => {
    const created = await register().expect(201);
    expect(created.body).toEqual({ id: expect.any(String), name: 'Maria', email: 'maria@fiapx.local' });

    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'maria@fiapx.local', password: 'secret123' })
      .expect(200);
    expect(login.body).toEqual({ accessToken: expect.any(String), tokenType: 'Bearer', expiresIn: 3600 });

    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${login.body.accessToken}`)
      .expect(200, created.body);

    const metrics = await request(app.getHttpServer()).get('/metrics').expect(200);
    expect(metrics.text).toContain('fiapx_auth_registrations_total 1');
    expect(metrics.text).toContain('fiapx_auth_logins_total{result="success"} 1');
  });

  it('409 para e-mail duplicado', async () => {
    await register().expect(201);
    const response = await register().expect(409);
    expect(response.body.statusCode).toBe(409);
  });

  it('400 para payload inválido', async () => {
    await request(app.getHttpServer())
      .post('/auth/register')
      .send({ name: 'Maria', email: 'invalido', password: '123' })
      .expect(400);
  });

  it('401 para credenciais inválidas', async () => {
    await register().expect(201);
    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'maria@fiapx.local', password: 'errada' })
      .expect(401);
  });

  it('401 em /auth/me sem token, com token inválido ou usuário removido', async () => {
    await request(app.getHttpServer()).get('/auth/me').expect(401);
    await request(app.getHttpServer()).get('/auth/me').set('Authorization', 'Basic abc').expect(401);
    await request(app.getHttpServer()).get('/auth/me').set('Authorization', 'Bearer lixo').expect(401);

    await register().expect(201);
    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'maria@fiapx.local', password: 'secret123' });
    users.users.length = 0;
    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${login.body.accessToken}`)
      .expect(401);
  });
});
