import { Provider } from '@nestjs/common';
import { Pool } from 'pg';

export const PG_POOL = Symbol('PG_POOL');

export const pgPoolProvider: Provider = {
  provide: PG_POOL,
  useFactory: () => new Pool({ connectionString: process.env.DATABASE_URL, max: 10 }),
};
