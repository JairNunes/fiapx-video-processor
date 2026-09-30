import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AUTH_METRICS } from './application/ports/auth-metrics.port';
import { PASSWORD_HASHER } from './application/ports/password-hasher.port';
import { TOKEN_SERVICE } from './application/ports/token-service.port';
import { USER_REPOSITORY } from './application/ports/user-repository.port';
import { GetCurrentUserUseCase } from './application/use-cases/get-current-user.use-case';
import { LoginUserUseCase } from './application/use-cases/login-user.use-case';
import { RegisterUserUseCase } from './application/use-cases/register-user.use-case';
import { pgPoolProvider } from './infrastructure/database/pg-pool.provider';
import { PgUserRepository } from './infrastructure/database/pg-user.repository';
import { PrometheusAuthMetrics } from './infrastructure/metrics/prometheus-auth-metrics';
import { BcryptPasswordHasher } from './infrastructure/security/bcrypt-password-hasher';
import { JwtTokenService } from './infrastructure/security/jwt-token.service';
import { AuthController } from './presentation/http/auth.controller';
import { HealthController } from './presentation/http/health.controller';
import { MetricsController } from './presentation/http/metrics.controller';

@Module({
  imports: [
    JwtModule.registerAsync({
      useFactory: () => ({
        secret: process.env.JWT_SECRET ?? 'fiapx-dev-secret',
        signOptions: { algorithm: 'HS256', expiresIn: process.env.JWT_EXPIRES_IN ?? '1h' },
      }),
    }),
  ],
  controllers: [AuthController, HealthController, MetricsController],
  providers: [
    pgPoolProvider,
    PrometheusAuthMetrics,
    { provide: USER_REPOSITORY, useClass: PgUserRepository },
    { provide: PASSWORD_HASHER, useFactory: () => new BcryptPasswordHasher() },
    { provide: TOKEN_SERVICE, useClass: JwtTokenService },
    { provide: AUTH_METRICS, useExisting: PrometheusAuthMetrics },
    RegisterUserUseCase,
    LoginUserUseCase,
    GetCurrentUserUseCase,
  ],
})
export class AppModule {}
