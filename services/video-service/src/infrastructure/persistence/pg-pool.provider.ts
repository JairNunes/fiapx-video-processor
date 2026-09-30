import { Provider } from '@nestjs/common';
import { Pool } from 'pg';
import { APP_CONFIG } from '../../application/ports/tokens';
import { AppConfig } from '../../config';

export const PG_POOL = Symbol('PG_POOL');

export const pgPoolProvider: Provider = {
  provide: PG_POOL,
  inject: [APP_CONFIG],
  useFactory: (config: AppConfig) => new Pool({ connectionString: config.databaseUrl, max: 10 }),
};
