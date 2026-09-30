import { BadRequestException, ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { existsSync, mkdtempSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { ApplicationError } from '../../src/application/errors';
import { loadConfig } from '../../src/config';
import { ApplicationErrorFilter } from '../../src/presentation/http/application-error.filter';
import { JwtAuthGuard } from '../../src/presentation/http/jwt-auth.guard';
import {
  buildUploadOptions,
  decodeOriginalName,
  removeTempFiles,
  tempFileName,
  videoFileFilter,
} from '../../src/presentation/http/upload.options';

const config = { ...loadConfig({}), jwtSecret: 'segredo' };
const jwt = new JwtService();

function contextFor(authorization?: string) {
  const request: Record<string, unknown> = { headers: authorization ? { authorization } : {} };
  const context = { switchToHttp: () => ({ getRequest: () => request }) } as unknown as ExecutionContext;
  return { request, context };
}

describe('JwtAuthGuard', () => {
  const guard = new JwtAuthGuard(jwt, config);

  it('aceita token válido e popula o usuário', async () => {
    const token = await jwt.signAsync({ sub: 'u1', email: 'a@b.c', name: 'Ana' }, { secret: 'segredo' });
    const { request, context } = contextFor(`Bearer ${token}`);

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.user).toEqual({ id: 'u1', email: 'a@b.c', name: 'Ana' });
  });

  it('aceita token sem nome', async () => {
    const token = await jwt.signAsync({ sub: 'u1', email: 'a@b.c' }, { secret: 'segredo' });
    const { request, context } = contextFor(`Bearer ${token}`);
    await guard.canActivate(context);
    expect(request.user).toEqual({ id: 'u1', email: 'a@b.c', name: undefined });
  });

  it('rejeita sem token', async () => {
    await expect(guard.canActivate(contextFor().context)).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(guard.canActivate(contextFor('Basic x').context)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejeita assinatura inválida', async () => {
    const token = await jwt.signAsync({ sub: 'u1', email: 'a@b.c' }, { secret: 'outro' });
    await expect(guard.canActivate(contextFor(`Bearer ${token}`).context)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejeita payload sem sub/email', async () => {
    const token = await jwt.signAsync({ foo: 'bar' }, { secret: 'segredo' });
    await expect(guard.canActivate(contextFor(`Bearer ${token}`).context)).rejects.toBeInstanceOf(UnauthorizedException);
  });
});

describe('ApplicationErrorFilter', () => {
  it.each([
    ['NOT_FOUND', 404],
    ['CONFLICT', 409],
    ['UNAVAILABLE', 503],
    ['INVALID_INPUT', 400],
  ] as const)('%s -> %d', (code, status) => {
    const json = jest.fn();
    const response = { status: jest.fn().mockReturnValue({ json }) };
    const host = { switchToHttp: () => ({ getResponse: () => response }) } as never;

    new ApplicationErrorFilter().catch(new ApplicationError(code, 'msg'), host);

    expect(response.status).toHaveBeenCalledWith(status);
    expect(json).toHaveBeenCalledWith({ statusCode: status, error: code, message: 'msg' });
  });
});

describe('upload options', () => {
  it('filtra extensões', () => {
    const callback = jest.fn();
    videoFileFilter({}, { originalname: 'a.mp4' }, callback);
    expect(callback).toHaveBeenCalledWith(null, true);

    videoFileFilter({}, { originalname: 'a.exe' }, callback);
    expect(callback.mock.calls[1][0]).toBeInstanceOf(BadRequestException);
    expect(callback.mock.calls[1][1]).toBe(false);
  });

  it('decodifica nomes utf8 vindos como latin1', () => {
    expect(decodeOriginalName(Buffer.from('aulação.mp4', 'utf8').toString('latin1'))).toBe('aulação.mp4');
    expect(decodeOriginalName('ação.mp4')).toBe('ação.mp4');
  });

  it('gera nome temporário único preservando extensão', () => {
    expect(tempFileName('A.MP4')).toMatch(/^[0-9a-f-]{36}\.mp4$/);
  });

  it('configura disco e limite de tamanho', () => {
    const dir = join(mkdtempSync(join(tmpdir(), 'up-')), 'nested');
    const options = buildUploadOptions(dir, 2);
    expect(options.limits).toEqual({ fileSize: 2 * 1024 * 1024 });
    const storage = options.storage as { getDestination: Function; getFilename: Function };
    const destination = jest.fn();
    storage.getDestination({}, {}, destination);
    expect(destination).toHaveBeenCalledWith(null, dir);
    expect(existsSync(dir)).toBe(true);
    const filename = jest.fn();
    storage.getFilename({}, { originalname: 'x.mkv' }, filename);
    expect(filename.mock.calls[0][1]).toMatch(/\.mkv$/);
  });

  it('remove arquivos temporários', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'rm-')), 'a.mp4');
    writeFileSync(file, 'x');
    await removeTempFiles([file, '/nao/existe']);
    expect(existsSync(file)).toBe(false);
  });
});
