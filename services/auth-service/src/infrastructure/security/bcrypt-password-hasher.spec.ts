import { BcryptPasswordHasher } from './bcrypt-password-hasher';

describe('BcryptPasswordHasher', () => {
  it('gera hash bcrypt verificável', async () => {
    const hasher = new BcryptPasswordHasher(4);
    const hash = await hasher.hash('secret123');

    expect(hash).toMatch(/^\$2[aby]\$04\$/);
    await expect(hasher.compare('secret123', hash)).resolves.toBe(true);
    await expect(hasher.compare('wrong', hash)).resolves.toBe(false);
  });

  it('usa 10 rounds por padrão', async () => {
    await expect(new BcryptPasswordHasher().hash('x')).resolves.toMatch(/^\$2[aby]\$10\$/);
  });
});
