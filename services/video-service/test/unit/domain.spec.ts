import {
  buildStorageKey,
  buildZipKey,
  canTransition,
  isAllowedVideoFile,
  safeFileName,
  statusesThatCanMoveTo,
  toVideoDto,
  Video,
  zipDownloadName,
} from '../../src/domain/video';

const baseVideo: Video = {
  id: 'v1',
  userId: 'u1',
  userEmail: 'u1@fiapx.local',
  originalName: 'aula.mp4',
  storageKey: 'u1/v1/aula.mp4',
  status: 'PENDING',
  zipKey: null,
  frameCount: null,
  errorMessage: null,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:01.000Z'),
};

describe('domain/video', () => {
  it.each([
    ['PENDING', 'PROCESSING', true],
    ['PENDING', 'DONE', true],
    ['PENDING', 'FAILED', true],
    ['PROCESSING', 'DONE', true],
    ['PROCESSING', 'FAILED', true],
    ['PROCESSING', 'PROCESSING', false],
    ['DONE', 'PROCESSING', false],
    ['DONE', 'FAILED', false],
    ['FAILED', 'DONE', false],
    ['PROCESSING', 'PENDING', false],
  ] as const)('transição %s -> %s = %s', (from, to, expected) => {
    expect(canTransition(from, to)).toBe(expected);
  });

  it('lista os status de origem válidos', () => {
    expect(statusesThatCanMoveTo('PROCESSING')).toEqual(['PENDING']);
    expect(statusesThatCanMoveTo('DONE')).toEqual(['PENDING', 'PROCESSING']);
    expect(statusesThatCanMoveTo('PENDING')).toEqual([]);
  });

  it('aceita apenas extensões de vídeo suportadas', () => {
    expect(isAllowedVideoFile('a.MP4')).toBe(true);
    expect(isAllowedVideoFile('a.webm')).toBe(true);
    expect(isAllowedVideoFile('a.mkv')).toBe(true);
    expect(isAllowedVideoFile('a.txt')).toBe(false);
    expect(isAllowedVideoFile('semextensao')).toBe(false);
  });

  it('monta chaves e nomes', () => {
    expect(safeFileName('..\\x/../aula.mp4')).toBe('aula.mp4');
    expect(buildStorageKey('u', 'v', 'dir/aula.mp4')).toBe('u/v/aula.mp4');
    expect(buildZipKey('u', 'v')).toBe('u/v.zip');
    expect(zipDownloadName('minha aula.mov')).toBe('frames_minha aula.zip');
    expect(zipDownloadName('semext')).toBe('frames_semext.zip');
  });

  it('converte para DTO com downloadUrl apenas quando DONE', () => {
    expect(toVideoDto(baseVideo)).toEqual({
      id: 'v1',
      originalName: 'aula.mp4',
      status: 'PENDING',
      frameCount: null,
      errorMessage: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:01.000Z',
      downloadUrl: null,
    });
    expect(toVideoDto({ ...baseVideo, status: 'DONE', frameCount: 3 }).downloadUrl).toBe('/api/videos/v1/download');
  });
});
