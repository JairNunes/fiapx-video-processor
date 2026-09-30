import { Pool } from 'pg';

export const PG_POOL = Symbol('PG_POOL');

export function createPgPool(connectionString: string): Pool {
  return new Pool({ connectionString, max: 5 });
}
