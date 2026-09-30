import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common';
import { Pool } from 'pg';
import { NewUser, UserRepository } from '../../application/ports/user-repository.port';
import { EmailAlreadyInUseError } from '../../domain/errors';
import { User } from '../../domain/user';
import { PG_POOL } from './pg-pool.provider';

interface UserRow {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  created_at: Date;
}

const COLUMNS = 'id, name, email, password_hash, created_at';

function toUser(row: UserRow): User {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    passwordHash: row.password_hash,
    createdAt: row.created_at,
  };
}

@Injectable()
export class PgUserRepository implements UserRepository, OnModuleDestroy {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  async findByEmail(email: string): Promise<User | null> {
    const result = await this.pool.query<UserRow>(`SELECT ${COLUMNS} FROM users WHERE email = $1`, [email]);
    return result.rows[0] ? toUser(result.rows[0]) : null;
  }

  async findById(id: string): Promise<User | null> {
    const result = await this.pool.query<UserRow>(`SELECT ${COLUMNS} FROM users WHERE id = $1::uuid`, [id]);
    return result.rows[0] ? toUser(result.rows[0]) : null;
  }

  async create(user: NewUser): Promise<User> {
    try {
      const result = await this.pool.query<UserRow>(
        `INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING ${COLUMNS}`,
        [user.name, user.email, user.passwordHash],
      );
      return toUser(result.rows[0]);
    } catch (error) {
      if ((error as { code?: string }).code === '23505') {
        throw new EmailAlreadyInUseError();
      }
      throw error;
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
