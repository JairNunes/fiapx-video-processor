import { InvalidMessageError, parseVideoFailedMessage } from '../src/domain/video-failed-message';
import { envelope, failedEvent } from './fixtures';

describe('parseVideoFailedMessage', () => {
  it('extrai o payload de um envelope video.failed válido', () => {
    expect(parseVideoFailedMessage(envelope())).toEqual(failedEvent);
  });

  it('ignora campos extras do payload', () => {
    expect(parseVideoFailedMessage(envelope({}, { ...failedEvent, extra: 1 }))).toEqual(failedEvent);
  });

  it.each([
    ['JSON inválido', '{nope', 'conteúdo não é JSON válido'],
    ['envelope não objeto', '[]', 'envelope inválido'],
    ['envelope nulo', 'null', 'envelope inválido'],
    ['tipo desconhecido', envelope({ type: 'video.processed' }), 'tipo desconhecido: video.processed'],
    ['payload ausente', envelope({}, null), 'payload ausente'],
    ['campo ausente', envelope({}, { ...failedEvent, userEmail: undefined }), 'campo obrigatório ausente: userEmail'],
    ['campo vazio', envelope({}, { ...failedEvent, reason: '  ' }), 'campo obrigatório ausente: reason'],
    ['campo não string', envelope({}, { ...failedEvent, videoId: 42 }), 'campo obrigatório ausente: videoId'],
  ])('rejeita %s', (_label, raw, message) => {
    expect(() => parseVideoFailedMessage(raw)).toThrow(new InvalidMessageError(message));
  });
});
