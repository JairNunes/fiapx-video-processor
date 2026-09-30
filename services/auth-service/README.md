# auth-service

Cadastro e autenticação de usuários do FIAP X. Emite JWT HS256 (`{ sub, email, name }`) que o video-service valida localmente com o mesmo `JWT_SECRET`.

## Endpoints (porta 3010; via gateway em `/api/auth/*`)

| Método | Rota | Resposta |
|---|---|---|
| POST | `/auth/register` `{ name, email, password }` | `201 { id, name, email }` · 409 e-mail já existe · 400 validação (senha ≥ 6) |
| POST | `/auth/login` `{ email, password }` | `200 { accessToken, tokenType: "Bearer", expiresIn }` (segundos) · 401 |
| GET | `/auth/me` (Bearer) | `200 { id, name, email }` · 401 |
| GET | `/health` | `200 { status: "ok" }` |
| GET | `/metrics` | Prometheus (`fiapx_auth_*`, `fiapx_auth_registrations_total`, `fiapx_auth_logins_total{result}`) |
| GET | `/docs` | Swagger UI |

## Variáveis de ambiente

| Variável | Exemplo |
|---|---|
| `PORT` | `3010` |
| `DATABASE_URL` | `postgres://fiapx:fiapx@postgres:5432/auth_db` |
| `JWT_SECRET` | `fiapx-dev-secret` |
| `JWT_EXPIRES_IN` | `1h` |

A tabela `users` é criada por `infra/postgres/init.sql`; o serviço não roda migrations.

## Estrutura

`src/domain` (entidade e erros) · `src/application` (use cases + ports) · `src/infrastructure` (pg, bcryptjs, @nestjs/jwt, prom-client) · `src/presentation/http` (controllers, DTOs, guard, filtro).

## Como testar

```bash
npm ci
npm run typecheck
npm run build
npm test -- --coverage
```

Os testes usam fakes dos ports e sobem a aplicação HTTP com supertest (sem Postgres). Cobertura mínima de 80% garantida por `coverageThreshold`; `main.ts`, `*.module.ts` e o adapter `pg` ficam fora da medição.
