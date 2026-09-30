import { randomUUID } from 'crypto';
import { AuthMetrics, LoginResult } from '../src/application/ports/auth-metrics.port';
import { PasswordHasher } from '../src/application/ports/password-hasher.port';
import { NewUser, UserRepository } from '../src/application/ports/user-repository.port';
import { User } from '../src/domain/user';

export class InMemoryUserRepository implements UserRepository {
  readonly users: User[] = [];

  async findByEmail(email: string): Promise<User | null> {
    return this.users.find((user) => user.email === email) ?? null;
  }

  async findById(id: string): Promise<User | null> {
    return this.users.find((user) => user.id === id) ?? null;
  }

  async create(user: NewUser): Promise<User> {
    const created: User = { id: randomUUID(), createdAt: new Date(), ...user };
    this.users.push(created);
    return created;
  }
}

export class FakePasswordHasher implements PasswordHasher {
  async hash(plain: string): Promise<string> {
    return `hashed:${plain}`;
  }

  async compare(plain: string, hash: string): Promise<boolean> {
    return hash === `hashed:${plain}`;
  }
}

export class SpyAuthMetrics implements AuthMetrics {
  registrations = 0;
  logins: LoginResult[] = [];

  registration(): void {
    this.registrations += 1;
  }

  login(result: LoginResult): void {
    this.logins.push(result);
  }
}
